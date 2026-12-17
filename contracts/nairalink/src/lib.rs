#![no_std]
//! NairaLink: on-chain invoices and payment links for freelancers.
//!
//! A freelancer creates an invoice for a fixed amount of a Stellar token
//! (USDC or XLM through its Stellar Asset Contract). Anyone with the link can
//! pay it. The contract moves the money straight from the payer to the
//! freelancer in one transaction, so nobody (including this contract) ever
//! holds the funds. A freelancer can optionally route a share of every payment
//! to a second "savings" address, so part of each payment is saved in dollars
//! before it is ever converted to Naira.

use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, symbol_short, token, Address, Env,
    String, Vec,
};

/// Basis points in 100%.
const BPS_DENOMINATOR: u32 = 10_000;
/// Longest description accepted, in bytes.
const MAX_DESCRIPTION_LEN: u32 = 280;
/// Roughly 30 days of ledgers (5s each); persistent entries are extended to this.
const TTL_EXTEND_TO: u32 = 518_400;
const TTL_THRESHOLD: u32 = TTL_EXTEND_TO - 17_280;

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq, PartialOrd, Ord)]
#[repr(u32)]
pub enum Error {
    InvalidAmount = 1,
    InvalidSplit = 2,
    DescriptionTooLong = 3,
    NotFound = 4,
    NotOpen = 5,
    Expired = 6,
    SelfPayment = 7,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Status {
    Open,
    Paid,
    Cancelled,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Invoice {
    pub id: u64,
    pub freelancer: Address,
    pub token: Address,
    /// Amount in the token's smallest unit (7 decimals for Stellar assets).
    pub amount: i128,
    pub description: String,
    /// Unix timestamp after which the invoice can no longer be paid (0 = never).
    pub expires_at: u64,
    /// Address that receives the savings share of each payment, if any.
    pub savings_to: Option<Address>,
    /// Savings share in basis points (0 when there is no savings address).
    pub savings_bps: u32,
    pub status: Status,
    pub created_at: u64,
    pub payer: Option<Address>,
    pub paid_at: u64,
}

#[contracttype]
#[derive(Clone)]
enum DataKey {
    NextId,
    Invoice(u64),
    ByFreelancer(Address),
}

#[contract]
pub struct NairaLink;

#[contractimpl]
impl NairaLink {
    /// Creates an invoice and returns its id. The freelancer must sign.
    pub fn create_invoice(
        env: Env,
        freelancer: Address,
        token: Address,
        amount: i128,
        description: String,
        expires_at: u64,
        savings_to: Option<Address>,
        savings_bps: u32,
    ) -> Result<u64, Error> {
        freelancer.require_auth();

        if amount <= 0 {
            return Err(Error::InvalidAmount);
        }
        if description.len() > MAX_DESCRIPTION_LEN {
            return Err(Error::DescriptionTooLong);
        }
        match &savings_to {
            Some(to) => {
                if savings_bps == 0 || savings_bps > BPS_DENOMINATOR / 2 || *to == freelancer {
                    return Err(Error::InvalidSplit);
                }
            }
            None => {
                if savings_bps != 0 {
                    return Err(Error::InvalidSplit);
                }
            }
        }

        let id: u64 = env
            .storage()
            .instance()
            .get(&DataKey::NextId)
            .unwrap_or(1u64);
        env.storage().instance().set(&DataKey::NextId, &(id + 1));
        env.storage()
            .instance()
            .extend_ttl(TTL_THRESHOLD, TTL_EXTEND_TO);

        let invoice = Invoice {
            id,
            freelancer: freelancer.clone(),
            token,
            amount,
            description,
            expires_at,
            savings_to,
            savings_bps,
            status: Status::Open,
            created_at: env.ledger().timestamp(),
            payer: None,
            paid_at: 0,
        };
        save_invoice(&env, &invoice);

        let list_key = DataKey::ByFreelancer(freelancer.clone());
        let mut ids: Vec<u64> = env
            .storage()
            .persistent()
            .get(&list_key)
            .unwrap_or(Vec::new(&env));
        ids.push_back(id);
        env.storage().persistent().set(&list_key, &ids);
        env.storage()
            .persistent()
            .extend_ttl(&list_key, TTL_THRESHOLD, TTL_EXTEND_TO);

        #[allow(deprecated)]
        env.events()
            .publish((symbol_short!("created"), freelancer), (id, amount));
        Ok(id)
    }

    /// Pays an open invoice in full. The payer must sign. Funds go straight
    /// from the payer to the freelancer (and the savings address, if set).
    pub fn pay(env: Env, id: u64, payer: Address) -> Result<Invoice, Error> {
        payer.require_auth();

        let mut invoice = load_invoice(&env, id)?;
        if invoice.status != Status::Open {
            return Err(Error::NotOpen);
        }
        if invoice.expires_at != 0 && env.ledger().timestamp() > invoice.expires_at {
            return Err(Error::Expired);
        }
        if payer == invoice.freelancer {
            return Err(Error::SelfPayment);
        }

        let client = token::Client::new(&env, &invoice.token);
        let (to_freelancer, to_savings) = split_amount(invoice.amount, invoice.savings_bps);
        if let Some(to) = &invoice.savings_to {
            if to_savings > 0 {
                client.transfer(&payer, to, &to_savings);
            }
        }
        client.transfer(&payer, &invoice.freelancer, &to_freelancer);

        invoice.status = Status::Paid;
        invoice.payer = Some(payer.clone());
        invoice.paid_at = env.ledger().timestamp();
        save_invoice(&env, &invoice);

        #[allow(deprecated)]
        env.events().publish(
            (symbol_short!("paid"), invoice.freelancer.clone()),
            (id, payer, invoice.amount),
        );
        Ok(invoice)
    }

    /// Cancels an open invoice. Only the freelancer who created it can cancel.
    pub fn cancel(env: Env, id: u64) -> Result<(), Error> {
        let mut invoice = load_invoice(&env, id)?;
        invoice.freelancer.require_auth();
        if invoice.status != Status::Open {
            return Err(Error::NotOpen);
        }
        invoice.status = Status::Cancelled;
        save_invoice(&env, &invoice);

        #[allow(deprecated)]
        env.events()
            .publish((symbol_short!("cancel"), invoice.freelancer), id);
        Ok(())
    }

    pub fn get_invoice(env: Env, id: u64) -> Result<Invoice, Error> {
        load_invoice(&env, id)
    }

    /// Invoices created by a freelancer, newest first, at most `limit` (max 50).
    pub fn list_invoices(env: Env, freelancer: Address, limit: u32) -> Vec<Invoice> {
        let ids: Vec<u64> = env
            .storage()
            .persistent()
            .get(&DataKey::ByFreelancer(freelancer))
            .unwrap_or(Vec::new(&env));
        let limit = if limit == 0 || limit > 50 { 50 } else { limit };
        let mut out = Vec::new(&env);
        let mut i = ids.len();
        while i > 0 && out.len() < limit {
            i -= 1;
            if let Ok(inv) = load_invoice(&env, ids.get_unchecked(i)) {
                out.push_back(inv);
            }
        }
        out
    }

    /// Number of invoices created so far.
    pub fn invoice_count(env: Env) -> u64 {
        env.storage()
            .instance()
            .get::<_, u64>(&DataKey::NextId)
            .unwrap_or(1)
            - 1
    }
}

/// Splits `amount` into (freelancer share, savings share). Rounding always
/// favours the freelancer, and the two parts always add up to `amount`.
fn split_amount(amount: i128, savings_bps: u32) -> (i128, i128) {
    let savings = amount * (savings_bps as i128) / (BPS_DENOMINATOR as i128);
    (amount - savings, savings)
}

fn load_invoice(env: &Env, id: u64) -> Result<Invoice, Error> {
    env.storage()
        .persistent()
        .get(&DataKey::Invoice(id))
        .ok_or(Error::NotFound)
}

fn save_invoice(env: &Env, invoice: &Invoice) {
    let key = DataKey::Invoice(invoice.id);
    env.storage().persistent().set(&key, invoice);
    env.storage()
        .persistent()
        .extend_ttl(&key, TTL_THRESHOLD, TTL_EXTEND_TO);
}

#[cfg(test)]
mod test;
