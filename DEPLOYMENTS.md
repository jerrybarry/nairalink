# Testnet deployment

Deployed by CI on 2026-12-17 14:19 UTC.

| What | Value |
| --- | --- |
| Contract | [`CCICZ7RKQCK6LAABNQWLAIXOK25QMEMN5XEGJYGW5NSTKKWWYZQHVI2X`](https://stellar.expert/explorer/testnet/contract/CCICZ7RKQCK6LAABNQWLAIXOK25QMEMN5XEGJYGW5NSTKKWWYZQHVI2X) |
| Deploy tx | [`32915239c22590e4e7134ada1a36c980b0c88e4b51ca6450fd9b661c2a1a7f62`](https://stellar.expert/explorer/testnet/tx/32915239c22590e4e7134ada1a36c980b0c88e4b51ca6450fd9b661c2a1a7f62) |
| XLM asset contract | `CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC` |
| USDC asset contract | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |

## Live demo run

A freelancer created invoice #1 for 100 XLM with 20% routed to a savings wallet, and a client paid it.

| Step | Transaction |
| --- | --- |
| create_invoice | [`49a4c7a69915f4b3b1734709a07dbf7085b3a3321e3deea6699717c5a2543d07`](https://stellar.expert/explorer/testnet/tx/49a4c7a69915f4b3b1734709a07dbf7085b3a3321e3deea6699717c5a2543d07) |
| pay | [`fca7d14fe8519f446f675417a30ab99a653d702cda3671faada081eb2b03443d`](https://stellar.expert/explorer/testnet/tx/fca7d14fe8519f446f675417a30ab99a653d702cda3671faada081eb2b03443d) |

Accounts: freelancer `GD7MQDFOHV5B63JN7VCRE2AANRZMVLDSXEIILU2KEVADLHKXRHRUVAIP`, client `GDCMILXVLRBJABRMUXACRZ6Z6X5627P5OBAZD76CCMFCILWJSU2T2IMF`, savings `GDU6KBOSGYM2QX6QZ6UOKXXOJGAGAB337SU6YRYTYQKXPZIBFVBSIPYU`.
On the pay transaction you can see two transfers: 80 XLM to the freelancer and 20 XLM to savings.

Invoice state after payment:

```
{"amount":"1000000000","created_at":1797517184,"description":"Demo: logo design, 3 concepts","expires_at":0,"freelancer":"GD7MQDFOHV5B63JN7VCRE2AANRZMVLDSXEIILU2KEVADLHKXRHRUVAIP","id":1,"paid_at":1797517189,"payer":"GDCMILXVLRBJABRMUXACRZ6Z6X5627P5OBAZD76CCMFCILWJSU2T2IMF","savings_bps":2000,"savings_to":"GDU6KBOSGYM2QX6QZ6UOKXXOJGAGAB337SU6YRYTYQKXPZIBFVBSIPYU","status":"Paid","token":"CDLZFC3SYJYDZT7K67VZ75HPJVIEUVNIXF47ZG2FB2RMQQVU2HHGCYSC"}
```
