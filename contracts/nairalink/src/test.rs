#![cfg(test)]
extern crate std;

use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
    Address, Env, String,
};

struct Setup<'a> {
    env: Env,
    contract: NairaLinkClient<'a>,
    token: TokenClient<'a>,
    freelancer: Address,
    client: Address,
}

fn setup<'a>() -> Setup<'a> {
    let env = Env::default();
    env.mock_all_auths();

    let issuer = Address::generate(&env);
    let sac = env.register_stellar_asset_contract_v2(issuer);
    let token = TokenClient::new(&env, &sac.address());
    let admin = StellarAssetClient::new(&env, &sac.address());

    let freelancer = Address::generate(&env);
    let client = Address::generate(&env);
    admin.mint(&client, &1_000_0000000);

    let id = env.register(NairaLink, ());
    let contract = NairaLinkClient::new(&env, &id);
    Setup {
        env,
        contract,
        token,
        freelancer,
        client,
    }
}

fn desc(env: &Env) -> String {
    String::from_str(env, "Landing page design, 3 screens")
}

#[test]
fn create_and_pay_moves_funds_directly() {
    let s = setup();
    let id = s.contract.create_invoice(
        &s.freelancer,
        &s.token.address,
        &250_0000000,
        &desc(&s.env),
        &0,
        &None,
        &0,
    );
    assert_eq!(id, 1);
    assert_eq!(s.contract.invoice_count(), 1);

    let paid = s.contract.pay(&id, &s.client);
    assert_eq!(paid.status, Status::Paid);
    assert_eq!(paid.payer, Some(s.client.clone()));
    assert_eq!(s.token.balance(&s.freelancer), 250_0000000);
    assert_eq!(s.token.balance(&s.client), 750_0000000);
    // The contract never holds funds.
    assert_eq!(s.token.balance(&s.contract.address), 0);
}

#[test]
fn savings_split_routes_share_and_sums_exactly() {
    let s = setup();
    let savings = Address::generate(&s.env);
    let id = s.contract.create_invoice(
        &s.freelancer,
        &s.token.address,
        &100_0000001, // odd amount to test rounding
        &desc(&s.env),
        &0,
        &Some(savings.clone()),
        &2_000, // 20%
    );
    s.contract.pay(&id, &s.client);
    let to_savings = s.token.balance(&savings);
    let to_freelancer = s.token.balance(&s.freelancer);
    assert_eq!(to_savings, 20_0000000);
    assert_eq!(to_freelancer, 80_0000001);
    assert_eq!(to_savings + to_freelancer, 100_0000001);
}

#[test]
fn cannot_pay_twice() {
    let s = setup();
    let id = s.contract.create_invoice(
        &s.freelancer, &s.token.address, &10_0000000, &desc(&s.env), &0, &None, &0,
    );
    s.contract.pay(&id, &s.client);
    let res = s.contract.try_pay(&id, &s.client);
    assert_eq!(res, Err(Ok(Error::NotOpen)));
    assert_eq!(s.token.balance(&s.freelancer), 10_0000000);
}

#[test]
fn expired_invoice_cannot_be_paid() {
    let s = setup();
    s.env.ledger().with_mut(|l| l.timestamp = 1_000);
    let id = s.contract.create_invoice(
        &s.freelancer, &s.token.address, &10_0000000, &desc(&s.env), &2_000, &None, &0,
    );
    s.env.ledger().with_mut(|l| l.timestamp = 2_001);
    assert_eq!(s.contract.try_pay(&id, &s.client), Err(Ok(Error::Expired)));
}

#[test]
fn cancelled_invoice_cannot_be_paid() {
    let s = setup();
    let id = s.contract.create_invoice(
        &s.freelancer, &s.token.address, &10_0000000, &desc(&s.env), &0, &None, &0,
    );
    s.contract.cancel(&id);
    assert_eq!(s.contract.get_invoice(&id).status, Status::Cancelled);
    assert_eq!(s.contract.try_pay(&id, &s.client), Err(Ok(Error::NotOpen)));
}

#[test]
fn rejects_bad_input() {
    let s = setup();
    let e = &s.env;
    assert_eq!(
        s.contract.try_create_invoice(&s.freelancer, &s.token.address, &0, &desc(e), &0, &None, &0),
        Err(Ok(Error::InvalidAmount))
    );
    let other = Some(Address::generate(e));
    assert_eq!(
        s.contract.try_create_invoice(&s.freelancer, &s.token.address, &5, &desc(e), &0, &other, &6_000),
        Err(Ok(Error::InvalidSplit))
    );
    let to_self = Some(s.freelancer.clone());
    assert_eq!(
        s.contract.try_create_invoice(&s.freelancer, &s.token.address, &5, &desc(e), &0, &to_self, &1_000),
        Err(Ok(Error::InvalidSplit))
    );
    assert_eq!(
        s.contract.try_create_invoice(&s.freelancer, &s.token.address, &5, &desc(e), &0, &None, &1_000),
        Err(Ok(Error::InvalidSplit))
    );
    let id = s.contract.create_invoice(&s.freelancer, &s.token.address, &5, &desc(e), &0, &None, &0);
    assert_eq!(s.contract.try_pay(&id, &s.freelancer), Err(Ok(Error::SelfPayment)));
    assert_eq!(s.contract.try_get_invoice(&99), Err(Ok(Error::NotFound)));
}

#[test]
fn lists_newest_first_with_limit() {
    let s = setup();
    for n in 1..=4i128 {
        s.contract.create_invoice(
            &s.freelancer, &s.token.address, &(n * 1_0000000), &desc(&s.env), &0, &None, &0,
        );
    }
    let list = s.contract.list_invoices(&s.freelancer, &3);
    assert_eq!(list.len(), 3);
    assert_eq!(list.get_unchecked(0).id, 4);
    assert_eq!(list.get_unchecked(2).id, 2);
    let other = Address::generate(&s.env);
    assert_eq!(s.contract.list_invoices(&other, &10).len(), 0);
}

#[test]
fn requires_freelancer_and_payer_auth() {
    let s = setup();
    let id = s.contract.create_invoice(
        &s.freelancer, &s.token.address, &10_0000000, &desc(&s.env), &0, &None, &0,
    );
    let auths = s.env.auths();
    assert_eq!(auths[0].0, s.freelancer);
    s.contract.pay(&id, &s.client);
    let auths = s.env.auths();
    assert_eq!(auths[0].0, s.client);
}
