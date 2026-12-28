# Outlier scan

## 1. Learn from all fills, check the same fills

1476 fills, 546 of them glitched.

| Method                 | Glitched fills caught | Others flagged |
| ---------------------- | --------------------- | -------------- |
| z-score                | 0 of 546              | 0              |
| MAD                    | 0 of 546              | 0              |
| IQR                    | 0 of 546              | 0              |
| isolation forest       | 9 of 546              | 6              |
| **at least 3 methods** | 0 of 546              | 0              |

All 15 fills flagged by at least one method: `out/alerts_all.csv`

## 2. Same, but rebalanced

934 fills, 4 of them glitched.

| Method                 | Glitched fills caught | Others flagged |
| ---------------------- | --------------------- | -------------- |
| z-score                | 4 of 4                | 14             |
| MAD                    | 4 of 4                | 29             |
| IQR                    | 4 of 4                | 1              |
| isolation forest       | 4 of 4                | 6              |
| **at least 3 methods** | 4 of 4                | 1              |

**ALERT**, at least 3 of 4 methods agree (5 fills):

| Votes | Kind | Auction  | Order        | Surplus     | Reward (of volume) |
| ----- | ---- | -------- | ------------ | ----------- | ------------------ |
| 4/4   | buy  | 24281884 | `0x3971adfb` | 876,701.87% | 630,754.66%        |
| 4/4   | buy  | 24281689 | `0x3971adfb` | 790,022.53% | 558,303.78%        |
| 4/4   | buy  | 24304957 | `0x3c8a1b22` | 463,328.84% | 456,572.07%        |
| 4/4   | buy  | 24297973 | `0x3c8a1b22` | 319,431.09% | 319,431.89%        |
| 3/4   | sell | 24285234 | `0x2aef638a` | 0.11%       | 11,238.98%         |

All 39 fills flagged by at least one method: `out/alerts_rebalanced.csv`

## 3. Learn from 25 Feb - 3 Mar only (202 fills), check all later fills

1274 fills, 546 of them glitched.

| Method                 | Glitched fills caught | Others flagged |
| ---------------------- | --------------------- | -------------- |
| z-score                | 546 of 546            | 37             |
| MAD                    | 546 of 546            | 13             |
| IQR                    | 546 of 546            | 2              |
| isolation forest       | 546 of 546            | 8              |
| **at least 3 methods** | 546 of 546            | 2              |

**ALERT**, at least 3 of 4 methods agree (548 fills):

| Votes | Kind | Auction  | Order        | Surplus       | Reward (of volume) |
| ----- | ---- | -------- | ------------ | ------------- | ------------------ |
| 4/4   | buy  | 24277120 | `0x3971adfb` | 3,038,062.52% | 3,038,063.31%      |
| 4/4   | buy  | 24277124 | `0x3971adfb` | 3,029,367.80% | 3,029,368.59%      |
| 4/4   | buy  | 24272034 | `0x3971adfb` | 2,799,637.40% | 2,799,638.20%      |
| 4/4   | buy  | 24277321 | `0x3971adfb` | 2,798,259.00% | 2,798,259.79%      |
| 4/4   | buy  | 24277606 | `0x3971adfb` | 2,637,666.75% | 2,637,667.54%      |

... and 543 more.

All 584 fills flagged by at least one method: `out/alerts_learned.csv`

## 4. Perfect model: learn from all 930 safe fills, check everything

1476 fills, 546 of them glitched.

| Method                 | Glitched fills caught | Others flagged |
| ---------------------- | --------------------- | -------------- |
| z-score                | 546 of 546            | 46             |
| MAD                    | 546 of 546            | 32             |
| IQR                    | 546 of 546            | 1              |
| isolation forest       | 546 of 546            | 10             |
| **at least 3 methods** | 546 of 546            | 1              |

**ALERT**, at least 3 of 4 methods agree (547 fills):

| Votes | Kind | Auction  | Order        | Surplus       | Reward (of volume) |
| ----- | ---- | -------- | ------------ | ------------- | ------------------ |
| 4/4   | buy  | 24277120 | `0x3971adfb` | 3,038,062.52% | 3,038,063.31%      |
| 4/4   | buy  | 24277124 | `0x3971adfb` | 3,029,367.80% | 3,029,368.59%      |
| 4/4   | buy  | 24272034 | `0x3971adfb` | 2,799,637.40% | 2,799,638.20%      |
| 4/4   | buy  | 24277321 | `0x3971adfb` | 2,798,259.00% | 2,798,259.79%      |
| 4/4   | buy  | 24277606 | `0x3971adfb` | 2,637,666.75% | 2,637,667.54%      |

... and 542 more.

All 611 fills flagged by at least one method: `out/alerts_perfect.csv`
