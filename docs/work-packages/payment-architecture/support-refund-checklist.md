# Support Refund Checklist (Paddle Billing Live)

Follow these steps in order for every customer refund request:

1. **Paddle live dashboard**: open **Transactions** and find the customer's transaction; note the date, amount, and product.
2. **Admin Purchases Ledger**: search by the transaction ID; check the refund-window column (inside `"Day N of 30"`) and the refunded amount.
3. **Refund check box**: enter the customer's email; read the eligibility, PDF exports counted, and whether exports were made since the purchase.
4. **Decide**: a refund inside 30 days with no heavy use is normally approved; any refund, even partial, revokes access and ends the subscription.
5. **Refund in Paddle**: go to **Transactions** → open the transaction → **Actions** → **Refund**; choose full or partial, give a reason, and confirm.
6. **Verify**: Paddle **Notifications** shows HTTP `200` for the adjustment; the Admin Purchases Ledger row shows `"Refunded $X of $Y"`; for a subscription, confirm in Paddle that it is canceled.

> **Note:** Do not use `run_sql` to call `public.admin_refund_eligibility`. That function checks `public.has_role('admin')`, which requires a logged-in admin JWT (`auth.uid()`) and raises `42501` (`admin_required`) when run without one. Always use the **Refund check** box in the Admin Purchases Ledger.
