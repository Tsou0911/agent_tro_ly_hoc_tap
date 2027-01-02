import { getActiveLocale, type Locale } from "./index";
import { vi } from "./vi";

type Row = Record<Exclude<Locale, "vi">, string>;
const row = (en: string, zh: string, ja: string, ko: string, de: string): Row => ({ en, zh, ja, ko, de });

/** What the SQL functions raise for people to read, by its Vietnamese text; "%" stands for a number. db-errors.test.ts compares it with schema.sql. */
export const DB_ERRORS: Record<string, Row> = {
  // Exams
  "Bài kiểm tra đã hết hạn.": row("The time for this test is over.", "考试时间已结束。", "テストの受験期限が過ぎました。", "시험 시간이 종료되었습니다.", "Die Zeit für diesen Test ist abgelaufen."),
  "Phiên thi không còn mở.": row("This exam session is no longer open.", "本场考试已关闭。", "この試験はすでに終了しています。", "이 시험은 더 이상 열려 있지 않습니다.", "Diese Prüfung ist nicht mehr geöffnet."),
  "Bài thi có giám sát chỉ làm và nộp được ở trang làm bài.": row("A proctored exam can only be taken and submitted on the exam page.", "监考考试只能在答题页面作答和提交。", "監視付き試験は受験ページでのみ解答・提出できます。", "감독 시험은 응시 페이지에서만 풀고 제출할 수 있습니다.", "Eine beaufsichtigte Prüfung kann nur auf der Prüfungsseite bearbeitet und abgegeben werden."),
  "Hãy bắt đầu bài kiểm tra trước khi nộp.": row("Start the test before you submit it.", "请先开始测试再提交。", "提出する前にテストを開始してください。", "제출하기 전에 시험을 시작하세요.", "Starte den Test, bevor du ihn abgibst."),
  "Bài kiểm tra chưa có câu hỏi.": row("This test has no questions yet.", "该测试还没有题目。", "このテストにはまだ問題がありません。", "이 시험에는 아직 문제가 없습니다.", "Dieser Test hat noch keine Fragen."),
  "Bài kiểm tra này đã được bắt đầu theo cách cũ. Hãy liên hệ giáo viên.": row("This test was started in an old version. Contact your teacher.", "该测试是用旧版本开始的，请联系老师。", "このテストは旧バージョンで開始されています。先生に連絡してください。", "이 시험은 이전 버전에서 시작되었습니다. 선생님께 문의하세요.", "Dieser Test wurde in einer alten Version begonnen. Wende dich an deine Lehrkraft."),
  "Bài thi đã bị khóa do vi phạm quy chế. Hãy liên hệ giáo viên.": row("The exam was locked because of rule violations. Contact your teacher.", "考试因违规已被锁定，请联系老师。", "規則違反のため試験がロックされました。先生に連絡してください。", "규정 위반으로 시험이 잠겼습니다. 선생님께 문의하세요.", "Die Prüfung wurde wegen Regelverstößen gesperrt. Wende dich an deine Lehrkraft."),
  "Bạn lưu bài quá nhanh. Hãy đợi một phút rồi thử lại.": row("You are saving too often. Wait a minute and try again.", "保存过于频繁，请等一分钟再试。", "保存の回数が多すぎます。1分待ってからもう一度お試しください。", "너무 자주 저장하고 있습니다. 1분 후 다시 시도하세요.", "Du speicherst zu oft. Warte eine Minute und versuche es erneut."),
  "Bài làm quá dài. Hãy rút gọn câu trả lời.": row("Your answers are too long. Please shorten them.", "答案过长，请缩短。", "解答が長すぎます。短くしてください。", "답안이 너무 깁니다. 줄여 주세요.", "Deine Antworten sind zu lang. Bitte kürze sie."),
  "Bạn đã dùng hết lượt nghe của phần này.": row("You have used all the plays of this section.", "本部分的播放次数已用完。", "このセクションの再生回数を使い切りました。", "이 부분의 듣기 횟수를 모두 사용했습니다.", "Du hast alle Wiedergaben dieses Teils verbraucht."),
  "Bạn đã ghi âm quá số lần cho phép trong bài này.": row("You have recorded more often than this exam allows.", "你在本场考试中的录音次数已超过上限。", "この試験で許可された録音回数を超えました。", "이 시험에서 허용된 녹음 횟수를 초과했습니다.", "Du hast die erlaubte Zahl von Aufnahmen in dieser Prüfung überschritten."),
  "Câu trả lời không hợp lệ.": row("The answers are not valid.", "答案无效。", "解答が無効です。", "답안이 올바르지 않습니다.", "Die Antworten sind ungültig."),
  "Bài thi này không có giám sát.": row("This exam is not proctored.", "本场考试没有监考。", "この試験は監視対象ではありません。", "이 시험은 감독 시험이 아닙니다.", "Diese Prüfung wird nicht beaufsichtigt."),
  "Dữ liệu giám sát không hợp lệ.": row("The proctoring data is not valid.", "监考数据无效。", "監視データが無効です。", "감독 데이터가 올바르지 않습니다.", "Die Aufsichtsdaten sind ungültig."),
  "Phiên thi này không bị khóa.": row("This exam session is not locked.", "本场考试未被锁定。", "この試験はロックされていません。", "이 시험은 잠겨 있지 않습니다.", "Diese Prüfung ist nicht gesperrt."),
  // Building and grading tests
  "Đề kiểm tra cần danh sách câu hỏi.": row("The test needs a list of questions.", "测试需要题目列表。", "テストには問題リストが必要です。", "시험에는 문제 목록이 필요합니다.", "Der Test braucht eine Liste von Fragen."),
  "Đề kiểm tra cần từ 1 đến 80 câu hỏi.": row("A test needs 1 to 80 questions.", "测试需要 1 到 80 道题。", "テストには1〜80問が必要です。", "시험에는 1~80개의 문제가 필요합니다.", "Ein Test braucht 1 bis 80 Fragen."),
  "Đề kiểm tra quá dài. Hãy rút gọn đoạn đọc hoặc tách thành nhiều đề.": row("The test is too long. Shorten the passages or split it into several tests.", "测试过长，请缩短阅读材料或拆成多份。", "テストが長すぎます。文章を短くするか、複数のテストに分けてください。", "시험이 너무 깁니다. 지문을 줄이거나 여러 시험으로 나누세요.", "Der Test ist zu lang. Kürze die Lesetexte oder teile ihn in mehrere Tests auf."),
  "Phần thi hoặc cài đặt đề không hợp lệ.": row("The sections or settings of the test are not valid.", "测试的部分或设置无效。", "テストのセクションまたは設定が無効です。", "시험의 구성 또는 설정이 올바르지 않습니다.", "Die Teile oder Einstellungen des Tests sind ungültig."),
  "Phần thi không hợp lệ.": row("A section of the test is not valid.", "测试中有无效的部分。", "テストのセクションが無効です。", "시험의 구성이 올바르지 않습니다.", "Ein Teil des Tests ist ungültig."),
  "Thông tin câu hỏi không hợp lệ.": row("The question details are not valid.", "题目信息无效。", "問題の情報が無効です。", "문제 정보가 올바르지 않습니다.", "Die Angaben zur Frage sind ungültig."),
  "Lựa chọn trắc nghiệm không hợp lệ.": row("The answer options are not valid.", "选择题的选项无效。", "選択肢が無効です。", "객관식 보기가 올바르지 않습니다.", "Die Antwortmöglichkeiten sind ungültig."),
  "Câu trắc nghiệm cần các lựa chọn khác nhau và đáp án khớp một lựa chọn.": row("A multiple-choice question needs different options and an answer that matches one of them.", "选择题的选项不能重复，且答案须与其中一项一致。", "選択問題には異なる選択肢と、そのいずれかに一致する正解が必要です。", "객관식 문제는 보기가 서로 달라야 하며 정답이 보기 중 하나와 일치해야 합니다.", "Eine Multiple-Choice-Frage braucht verschiedene Optionen und eine Antwort, die einer davon entspricht."),
  "Câu điền chỗ trống cần đáp án cho từng ô.": row("A gap-fill question needs an answer for every gap.", "填空题的每个空都需要答案。", "穴埋め問題にはすべての空欄の答えが必要です。", "빈칸 채우기 문제는 빈칸마다 정답이 필요합니다.", "Eine Lückentextfrage braucht für jede Lücke eine Antwort."),
  "Điểm toàn bài phải từ 0 đến 100.": row("The total score must be between 0 and 100.", "总分必须在 0 到 100 之间。", "合計点は0〜100の範囲で入力してください。", "총점은 0~100 사이여야 합니다.", "Die Gesamtpunktzahl muss zwischen 0 und 100 liegen."),
  "Đã có học viên làm bài này nên không xóa được.": row("Students have already taken this test, so it cannot be deleted.", "已有学员做过该测试，无法删除。", "すでに受験した学習者がいるため削除できません。", "이미 응시한 학습자가 있어 삭제할 수 없습니다.", "Dieser Test wurde bereits bearbeitet und kann nicht gelöscht werden."),
  "Câu tự luận và câu nói không có đáp án để sửa.": row("Essay and speaking questions have no answer key to correct.", "写作题和口语题没有可修改的答案。", "記述問題とスピーキング問題には修正できる正解がありません。", "서술형과 말하기 문제에는 수정할 정답이 없습니다.", "Aufsatz- und Sprechfragen haben keinen Lösungsschlüssel, der korrigiert werden kann."),
  "Hãy nhập đáp án.": row("Enter the answer.", "请输入答案。", "正解を入力してください。", "정답을 입력하세요.", "Gib die Lösung ein."),
  "Đáp án phải là một trong các lựa chọn.": row("The answer must be one of the options.", "答案必须是选项之一。", "正解は選択肢のいずれかにしてください。", "정답은 보기 중 하나여야 합니다.", "Die Lösung muss eine der Optionen sein."),
  // Materials
  "Đường dẫn tài liệu không hợp lệ.": row("The path of the material is not valid.", "资料路径无效。", "教材のパスが無効です。", "자료 경로가 올바르지 않습니다.", "Der Pfad des Materials ist ungültig."),
  "Tài liệu quá dài.": row("The material is too long.", "资料过长。", "教材が長すぎます。", "자료가 너무 깁니다.", "Das Material ist zu lang."),
  "Tài liệu của bạn đã chứa quá nhiều chữ. Hãy xóa bớt tài liệu cũ.": row("Your materials contain too much text. Delete some old ones.", "你的资料文字总量过多，请删除一些旧资料。", "教材の文字数が上限を超えました。古い教材を削除してください。", "자료의 글자 수가 너무 많습니다. 오래된 자료를 삭제하세요.", "Deine Materialien enthalten zu viel Text. Lösche einige alte."),
  "Tài liệu cần có nội dung.": row("The material has no content.", "资料不能为空。", "教材に内容がありません。", "자료에 내용이 있어야 합니다.", "Das Material hat keinen Inhalt."),
  "Vị trí đoạn không hợp lệ.": row("The position of a passage is not valid.", "段落位置无效。", "段落の位置が無効です。", "단락 위치가 올바르지 않습니다.", "Die Position eines Abschnitts ist ungültig."),
  // Practice and limits
  "Mã buổi luyện không hợp lệ.": row("The practice session is not valid.", "练习编号无效。", "練習セッションが無効です。", "연습 세션이 올바르지 않습니다.", "Die Übungssitzung ist ungültig."),
  "Bạn đã đổi lựa chọn đồng ý quá nhiều lần hôm nay. Hãy thử lại vào ngày mai.": row("You have changed your consent too many times today. Try again tomorrow.", "你今天更改同意选项的次数过多，请明天再试。", "本日は同意の変更回数が多すぎます。明日もう一度お試しください。", "오늘 동의 설정을 너무 많이 변경했습니다. 내일 다시 시도하세요.", "Du hast deine Einwilligung heute zu oft geändert. Versuche es morgen erneut."),
  "Bạn đã gửi 30 câu hỏi cho giáo viên trong 24 giờ qua. Hãy chờ giáo viên trả lời trước khi gửi thêm.": row("You have sent your teacher 30 questions in the last 24 hours. Wait for the answers before you send more.", "过去 24 小时你已向老师发送 30 个问题，请等老师回复后再发送。", "過去24時間に先生へ30件の質問を送りました。返信を待ってから送ってください。", "지난 24시간 동안 선생님께 질문 30개를 보냈습니다. 답변을 받은 후 더 보내세요.", "Du hast deiner Lehrkraft in den letzten 24 Stunden 30 Fragen geschickt. Warte auf die Antworten, bevor du weitere sendest."),
  "Bạn đã nộp 60 bài tự luyện trong 24 giờ qua. Hãy nghỉ một chút rồi làm tiếp.": row("You have submitted 60 exercises in the last 24 hours. Take a break and continue later.", "过去 24 小时你已提交 60 份练习，请休息一下再继续。", "過去24時間に60回分の練習を提出しました。少し休んでから続けてください。", "지난 24시간 동안 연습 60개를 제출했습니다. 잠시 쉬었다가 계속하세요.", "Du hast in den letzten 24 Stunden 60 Übungen abgegeben. Mach eine Pause und übe später weiter."),
  "Bạn đã tạo % mục trong 24 giờ qua. Hãy thử lại sau.": row("You have created % items in the last 24 hours. Try again later.", "过去 24 小时你已创建 % 项，请稍后再试。", "過去24時間に%件作成しました。後でもう一度お試しください。", "지난 24시간 동안 %개 항목을 만들었습니다. 나중에 다시 시도하세요.", "Du hast in den letzten 24 Stunden % Einträge erstellt. Versuche es später erneut."),
  "Đã đạt giới hạn % mục. Hãy liên hệ quản trị viên nếu cần thêm.": row("The limit of % items is reached. Contact the administrator if you need more.", "已达到 % 项的上限，如需更多请联系管理员。", "上限の%件に達しました。さらに必要な場合は管理者に連絡してください。", "한도인 %개에 도달했습니다. 더 필요하면 관리자에게 문의하세요.", "Das Limit von % Einträgen ist erreicht. Wende dich an die Administration, wenn du mehr brauchst."),
};

/** A database message in the reader's language; one that is not in the list becomes the general "invalid data" instead of Vietnamese. */
export function dbMessage(message: string): string {
  const locale = getActiveLocale();
  if (locale === "vi") return message;
  const text = (DB_ERRORS[message] ?? DB_ERRORS[message.replace(/\d+/, "%")])?.[locale];
  return text?.replace("%", /\d+/.exec(message)?.[0] ?? "") ?? vi.api.invalidData;
}
