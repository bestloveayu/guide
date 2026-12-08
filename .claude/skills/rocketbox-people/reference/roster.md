# 角色名單（Microsoft Rocketbox）

客艙專案使用 29 位角色（`cabin/js/people.js` 的 `ROSTER`）。分類依總覽圖目視判斷：

| 用途 | 角色 |
|---|---|
| 一般女性旅客 | Female_Adult_01, 02, 04, 06, 07, 11, 13, 17 |
| 一般男性旅客 | Male_Adult_01, 02, 04, 06, 07, 08, 11, 15, 16 |
| 長者（女） | Female_Adult_09（開襟衫）、Female_Adult_14（捲髮） |
| 長者（男） | Male_Adult_03（禿頭灰髮、格紋西裝）、Male_Adult_13（禿頭、菱格毛衣） |
| 兒童 | Female_Child_01、Male_Child_01（骨架為 Bip02，轉檔時改名） |
| VIP／商務艙 | Business_Female_01、Business_Male_01 |
| 空服員（可選、會染制服色） | Business_Female_02（短髮、紅外套）、Business_Female_03（盤髮）、Business_Female_01（長髮）、Business_Male_01 |
| 機長 | Pilot_Male_02（深色制服、四條槓、帽子） |
| 副機長 | Pilot_Female_01（白襯衫、帽子 `hat_color`） |

說明：

- Female_Adult_04 是頭巾長袍造型，Male_Adult_15 是白色長袍與帽子。
- 庫裡還有其他 Adults、Professions（醫師、警察、廚師等）與 Children（Female_Child_02、Male_Child_02）。

挑選規則（以座位與姓名雜湊決定，結果固定）：

- 約 52% 女性。
- 依旅客類型（child／elder／vip）選對應名單，其餘用一般名單。
- 姿勢：`sit`、`phone`、`docs`、`drink`、`listen`、`idle2` 中挑一種。child 與 medical 固定用 `sit`，drunk 用 `drink`。
