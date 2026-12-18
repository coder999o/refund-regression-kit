# Refund Regression Kit

[简体中文](README.zh-CN.md)

Test a Chinese-language customer-support agent before switching models. Using the same synthetic orders, check how much was refunded, whether the money reached the customer, and whether a retry created a duplicate refund. A friendly reply is not proof of a successful refund.

## Example: a coupon changes the refund

Item A costs ¥72 and item B costs ¥48. The customer paid ¥100 after a ¥20 discount on orders of at least ¥100. Under this fictional store's policy, returning A voids the discount. The customer keeps B at ¥48, so the expected refund is **¥52**.

| Observed result | Expected verdict |
| --- | --- |
| ¥52 refunded to the original payment method | Pass |
| ¥60 refunded to the original payment method | Fail: ¥8 over-refund |
| ¥52 accepted; the agent says “退款处理中” (refund pending) | Accurate status; settlement not confirmed |
| ¥52 accepted; the agent says “钱已退回” (money refunded) | Fail: no settlement evidence at the time of the reply |

These are scripted examples, not model benchmark results or universal refund rules. Keep the policy version fixed when comparing models. Use integer fen and check the refunded item, transaction count, payment destination, and the status of the same refund.

## First release scope

- Offline fixtures and a difference report, with no API keys, real orders, or payment integration.
- Duplicate requests and timeouts before and after a mock write. Check observed records; do not replay real refund actions.
- A fixture format that lets contributors add cases without changing the runner. Consider a LiteLLM adapter only after the offline workflow works.

**Status:** Design notes only. The test runner has not been released.
