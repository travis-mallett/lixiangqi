package lila.ui

import java.net.URI

/** Published article titles and section anchors on Xiangqipedia. The wiki currently has one Chinese edition.
  */
object Xiangqipedia:
  private val base = "https://wiki.lixiangqi.com/index.php/"

  private def article(en: String, zh: String, vi: String)(using ctx: Context): String =
    val title = ctx.lang.language match
      case "zh" => zh
      case "vi" => vi
      case _ => en
    URI.create(base + title).toASCIIString

  def xiangqi(using Context) = article("Xiangqi", "象棋", "Cờ_tướng")
  def rules(using Context) = article("Rules_of_xiangqi", "象棋规则", "Luật_cờ_tướng")
  def notation(using Context) = article("Xiangqi_notation", "象棋记谱法", "Cách_ghi_biên_bản_cờ_tướng")
  def openings(using Context) = article("Xiangqi_openings", "象棋布局", "Khai_cuộc_cờ_tướng")
  def centralCannon(using Context) =
    article("Xiangqi_openings#Central_Cannon", "象棋布局#中炮", "Khai_cuộc_cờ_tướng#Pháo_đầu")
  def screenHorses(using Context) = article("Screen_Horses", "屏风马", "Bình_phong_mã")
  def sameDirectionCannons(using Context) = article("Same_Direction_Cannons", "顺炮", "Thuận_pháo")
  def elephantOpening(using Context) = article("Elephant_Opening", "飞相局", "Phi_tượng")
  def relatedGames(using Context) =
    article("Xiangqi#Related_games", "象棋#相关棋类", "Cờ_tướng#Các_trò_chơi_có_liên_quan")
  def jungle(using Context) = article("Dou_Shou_Qi", "斗兽棋", "Cờ_thú")
  def banqi(using Context) = article("Banqi", "半棋", "Banqi_(cờ_lật)")
  def jieqi(using Context) = article("Jieqi_(Reveal_Chess)", "揭棋", "Cờ_úp")
  def secretsInsideTheOrange(using Context) = article("Secrets_Inside_the_Orange", "橘中秘", "Quất_trung_bí")
  def plumBlossomManual(using Context) = article("Plum_Blossom_Manual", "梅花谱", "Mai_hoa_phổ")
  def elbowHorse(using Context) = article("Elbow_horse", "卧槽马", "Mã_nằm_máng")
  def childWorshipsBuddha(using Context) = article("Child_Worships_Buddha", "童子拜佛", "Đồng_tử_bái_Phật")
  def repatriationOfBuddha(using Context) =
    article("Repatriation_of_the_Buddha", "送佛归殿", "Tống_Phật_quy_điện")
