#!/usr/bin/env node
/**
 * S2-15: builds supabase/seeds/self-learn-{en,zh}-collections.json: hand-written vocabulary decks outside the level lists.
 *   node scripts/self-learn-etl/build-collections.mjs
 * A deck is a row of DECKS. A word: [word, meaning, sentence, its Vietnamese, three wrong options, why, word pinyin, sentence pinyin].
 */
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const SOURCE = "Nội dung gốc soạn cho dự án; không chép tài liệu có bản quyền";
const md5 = (text) => createHash("md5").update(text).digest("hex");
const mix = (slug, options) => [...options].sort((x, y) => (md5(slug + x) < md5(slug + y) ? -1 : 1));

const DECKS = [
  { slug: "en-ielts-environment", language: "en-US", system: "CEFR", level: "B2", collection: "IELTS", topic: "Môi trường", words: [
    ["emission", "khí thải, sự phát thải", "Factories must measure every harmful emission they release.", "Các nhà máy phải đo mọi loại khí thải độc hại mà họ xả ra.", ["habitat", "harvest", "drought"], "Thứ nhà máy xả ra (release) và có hại là khí thải."],
    ["drought", "hạn hán", "After six months without rain, the region suffered a severe drought.", "Sau sáu tháng không mưa, vùng này bị hạn hán nghiêm trọng.", ["flood", "emission", "habitat"], "Sáu tháng không mưa thì gây hạn hán; flood (lũ lụt) trái nghĩa."],
    ["habitat", "môi trường sống (của động, thực vật)", "Cutting down the forest destroyed the natural habitat of many birds.", "Việc chặt rừng đã phá hủy môi trường sống tự nhiên của nhiều loài chim.", ["emission", "drought", "fuel"], "Rừng là nơi chim sinh sống, tức natural habitat."],
    ["renewable", "tái tạo được", "Wind and sunlight are renewable sources of energy.", "Gió và ánh nắng là các nguồn năng lượng tái tạo.", ["scarce", "toxic", "extinct"], "Gió và nắng không cạn khi dùng nên là nguồn năng lượng tái tạo."],
    ["extinct", "tuyệt chủng", "Dinosaurs became extinct millions of years ago.", "Khủng long đã tuyệt chủng hàng triệu năm trước.", ["renewable", "urban", "sustainable"], "Loài không còn cá thể nào sống là loài đã tuyệt chủng: become extinct."],
    ["conserve", "tiết kiệm, bảo tồn", "Turn off the tap while brushing your teeth to conserve water.", "Hãy khóa vòi nước khi đánh răng để tiết kiệm nước.", ["pollute", "waste", "emit"], "Khóa vòi là để tiết kiệm nước; waste (lãng phí) trái nghĩa."],
    ["contaminate", "làm nhiễm bẩn, làm ô nhiễm", "Chemicals from the factory may contaminate the river.", "Hóa chất từ nhà máy có thể làm ô nhiễm dòng sông.", ["conserve", "recycle", "restore"], "Hóa chất làm sông nhiễm bẩn; ba từ còn lại mang nghĩa có lợi."],
    ["sustainable", "bền vững", "The farm uses sustainable methods that protect the soil for future generations.", "Trang trại dùng các phương pháp bền vững, bảo vệ đất cho thế hệ sau.", ["harmful", "extinct", "temporary"], "Phương pháp giữ được đất cho thế hệ sau là phương pháp bền vững."],
  ] },
  { slug: "en-ielts-education", language: "en-US", system: "CEFR", level: "B2", collection: "IELTS", topic: "Giáo dục", words: [
    ["curriculum", "chương trình học", "The school added computer science to its curriculum this year.", "Năm nay trường đưa môn tin học vào chương trình học.", ["tuition", "scholarship", "attendance"], "Môn học được thêm vào chương trình học (curriculum)."],
    ["tuition", "học phí", "Many students work part-time to pay their tuition.", "Nhiều sinh viên làm thêm để đóng học phí.", ["curriculum", "attendance", "literacy"], "Động từ pay đi với khoản tiền: học phí."],
    ["literacy", "khả năng đọc viết", "The programme teaches adults to read and write in order to raise the literacy rate.", "Chương trình dạy người lớn đọc và viết để nâng tỷ lệ biết chữ.", ["curriculum", "dropout", "scholarship"], "Dạy đọc, viết thì nâng tỷ lệ biết chữ: literacy rate."],
    ["compulsory", "bắt buộc", "Primary education is compulsory, so every child must attend school.", "Giáo dục tiểu học là bắt buộc nên mọi trẻ em phải đến trường.", ["optional", "gifted", "vocational"], "Vế sau có must (phải) nên cần từ nghĩa là bắt buộc; optional trái nghĩa."],
    ["assess", "đánh giá", "Teachers use short tests to assess how much students have learned.", "Giáo viên dùng bài kiểm tra ngắn để đánh giá học sinh đã học được bao nhiêu.", ["enrol", "graduate", "neglect"], "Bài kiểm tra dùng để đánh giá: assess + how much…"],
    ["enrol", "đăng ký học, ghi danh", "You must enrol in the course before the end of August.", "Bạn phải đăng ký khóa học trước cuối tháng Tám.", ["assess", "expel", "require"], "Cụm cố định: enrol in a course (ghi danh vào khóa học)."],
    ["dropout", "người bỏ học giữa chừng", "As a high school dropout, he had no diploma and struggled to find work.", "Vì bỏ học cấp ba, anh ấy không có bằng và khó tìm việc.", ["graduate", "principal", "lecturer"], "Không có bằng vì bỏ học giữa chừng; graduate (người tốt nghiệp) thì có bằng."],
    ["vocational", "(thuộc) dạy nghề", "At the vocational school, she trained to become an electrician.", "Ở trường dạy nghề, cô ấy học để trở thành thợ điện.", ["compulsory", "primary", "theoretical"], "Học làm thợ điện là học nghề: vocational school."],
  ] },
  { slug: "en-special-it", language: "en-US", system: "CEFR", level: "B1", collection: "Chuyên ngành", topic: "Công nghệ thông tin", words: [
    ["database", "cơ sở dữ liệu", "All customer records are stored in a database.", "Mọi hồ sơ khách hàng được lưu trong một cơ sở dữ liệu.", ["keyboard", "password", "browser"], "Hồ sơ được lưu (stored) trong cơ sở dữ liệu."],
    ["encrypt", "mã hóa", "The app will encrypt your messages so that nobody else can read them.", "Ứng dụng sẽ mã hóa tin nhắn để không ai khác đọc được.", ["publish", "print", "upload"], "Muốn người khác không đọc được thì phải mã hóa."],
    ["bug", "lỗi phần mềm", "The program crashes because of a bug in the code.", "Chương trình bị sập vì một lỗi trong mã nguồn.", ["backup", "folder", "screen"], "Lỗi trong mã nguồn làm chương trình sập gọi là bug."],
    ["backup", "bản sao lưu", "Make a backup of your files in case the computer breaks.", "Hãy tạo bản sao lưu các tệp phòng khi máy tính hỏng.", ["bug", "virus", "password"], "Phòng khi máy hỏng thì cần bản sao lưu: make a backup."],
    ["deploy", "triển khai (phần mềm)", "The team will deploy the new version to the server tonight.", "Tối nay nhóm sẽ triển khai phiên bản mới lên máy chủ.", ["browse", "scroll", "crash"], "Đưa phiên bản mới lên máy chủ là deploy … to the server."],
    ["server", "máy chủ", "The website is down because the server has stopped working.", "Trang web không vào được vì máy chủ ngừng hoạt động.", ["mouse", "printer", "folder"], "Trang web chạy trên máy chủ; máy chủ dừng thì trang web không vào được."],
    ["interface", "giao diện", "The app has a simple interface, so new users can find every button easily.", "Ứng dụng có giao diện đơn giản nên người mới dễ tìm thấy mọi nút.", ["password", "server", "virus"], "Các nút người dùng nhìn thấy thuộc về giao diện."],
    ["browser", "trình duyệt", "Open the link in your browser to see the web page.", "Hãy mở liên kết trong trình duyệt để xem trang web.", ["database", "keyboard", "backup"], "Liên kết web được mở bằng trình duyệt."],
  ] },
  { slug: "zh-special-business", language: "zh-CN", system: "HSK", level: "HSK5", collection: "Chuyên ngành", topic: "Thương mại", words: [
    ["合同", "hợp đồng", "双方已经签了合同。", "Hai bên đã ký hợp đồng.", ["市场", "客户", "利润"], "Động từ 签 (ký) đi với 合同 (hợp đồng).", "hétong", "Shuāngfāng yǐjīng qiān le hétong."],
    ["客户", "khách hàng", "我们明天要去机场接一位重要的客户。", "Ngày mai chúng tôi ra sân bay đón một khách hàng quan trọng.", ["合同", "价格", "利润"], "Lượng từ 位 chỉ dùng cho người, nên cần 客户.", "kèhù", "Wǒmen míngtiān yào qù jīchǎng jiē yí wèi zhòngyào de kèhù."],
    ["利润", "lợi nhuận", "成本降低以后，公司的利润增加了。", "Sau khi chi phí giảm, lợi nhuận của công ty tăng lên.", ["地址", "发票", "谈判"], "Chi phí (成本) giảm thì lợi nhuận tăng.", "lìrùn", "Chéngběn jiàngdī yǐhòu, gōngsī de lìrùn zēngjiā le."],
    ["发票", "hóa đơn", "付款以后，请给我开一张发票。", "Sau khi thanh toán, xin xuất cho tôi một tờ hóa đơn.", ["市场", "利润", "客户"], "Cụm cố định 开发票 (xuất hóa đơn), lượng từ 张.", "fāpiào", "Fùkuǎn yǐhòu, qǐng gěi wǒ kāi yì zhāng fāpiào."],
    ["市场", "thị trường", "这家公司打算进入越南市场。", "Công ty này dự định vào thị trường Việt Nam.", ["发票", "合同", "订单"], "进入……市场 nghĩa là thâm nhập thị trường.", "shìchǎng", "Zhè jiā gōngsī dǎsuàn jìnrù Yuènán shìchǎng."],
    ["谈判", "đàm phán", "经过三天的谈判，双方终于达成了协议。", "Sau ba ngày đàm phán, hai bên cuối cùng đã đạt được thỏa thuận.", ["包装", "运输", "广告"], "Hai bên đạt thỏa thuận (达成协议) là nhờ đàm phán.", "tánpàn", "Jīngguò sān tiān de tánpàn, shuāngfāng zhōngyú dáchéng le xiéyì."],
    ["订单", "đơn đặt hàng", "工厂收到了五千件衬衫的订单。", "Nhà máy đã nhận đơn đặt hàng năm nghìn chiếc sơ mi.", ["市场", "利润", "谈判"], "Nhà máy nhận (收到) đơn đặt hàng cho một số lượng áo.", "dìngdān", "Gōngchǎng shōudào le wǔqiān jiàn chènshān de dìngdān."],
    ["出口", "xuất khẩu", "越南每年向很多国家出口大米。", "Mỗi năm Việt Nam xuất khẩu gạo sang nhiều nước.", ["付款", "谈判", "签名"], "Mẫu 向 + nước + 出口 + hàng hóa.", "chūkǒu", "Yuènán měi nián xiàng hěn duō guójiā chūkǒu dàmǐ."],
  ] },
];

for (const [language, system, file] of [["en-US", "CEFR", "self-learn-en-collections.json"], ["zh-CN", "HSK", "self-learn-zh-collections.json"]]) {
  const seed = { version: 1, language, level_system: system, generated_at: "2026-12-29T00:00:00.000Z", knowledge_items: [], exercise_sets: [], questions: [] };
  for (const deck of DECKS.filter((d) => d.language === language)) {
    const base = { language, level_system: system, display_level: deck.level, cefr_level: system === "CEFR" ? deck.level : null };
    seed.exercise_sets.push({ slug: `${deck.slug}-gap`, ...base, skill: "vocab", mode: "practice", title_vi: `${deck.collection} · ${deck.topic}`, description_vi: "Chọn từ điền vào câu.", estimated_minutes: 5, source_attribution: SOURCE });
    deck.words.forEach(([word, meaning, sentence, vi, wrong, why, pinyin, sentencePinyin], order_index) => {
      if (sentence.split(word).length !== 2) throw new Error(`${deck.slug}: "${word}" must stand once in its sentence`);
      const key = `${deck.slug}-${pinyin ? md5(word).slice(0, 8) : word}`;
      const shown = pinyin ? `${word} (${pinyin})` : word;
      seed.knowledge_items.push({
        slug: key, ...base, kind: "vocab", collection: deck.collection, topic: deck.topic, title_vi: `${shown} — ${meaning}`, title_target: word,
        summary_vi: `${shown}: ${meaning}.`, body_vi: why, examples: [{ target: sentence, ...(pinyin && { pinyin: sentencePinyin }), vi }],
        search_keywords: [word, pinyin, pinyin?.normalize("NFD").replace(/[\u0300-\u036f]/g, ""), deck.collection.toLowerCase(), "tu vung"].filter(Boolean).join(" "), source_attribution: SOURCE,
      });
      seed.questions.push({
        slug: `${key}-gap`, exercise_set_slug: `${deck.slug}-gap`, knowledge_item_slug: key, ...base, question_type: "mcq", order_index, passage: null, audio_url: null, points: 1,
        prompt_vi: "Chọn từ phù hợp nhất để hoàn thành câu.", prompt_target: sentence.replace(word, "___"), options: mix(key, [word, ...wrong]),
        answer: { accepted_answers: [word], normalizer_profile: "exact", static_explanation_vi: `${why}\n\nCâu đầy đủ: ${sentence}${pinyin ? `\nPinyin: ${sentencePinyin}` : ""}\nNghĩa: ${vi}`, distractor_notes_vi: {} },
      });
    });
  }
  writeFileSync(`supabase/seeds/${file}`, JSON.stringify(seed, null, 2) + "\n");
  console.log(`${file}: ${seed.knowledge_items.length} words, ${seed.questions.length} questions`);
}
