
const LINES = `
mon | 08:00 | 08:50 | LCS52-EN-L15 | Logic in computer science | 301L (Korkem Campus) | Lectures | Abutalipov .S.U
mon | 09:00 | 09:50 | LCS52-EN-L15 | Logic in computer science | 301L (Korkem Campus) | Lectures | Abutalipov .S.U
mon | 10:00 | 10:50 | LCS52-EN-P34 | Logic in computer science | 306P (Korkem Campus) | Practice lessons | Duman A..
mon | 11:00 | 11:50 | LCS52-EN-P34 | Logic in computer science | 306P (Korkem Campus) | Practice lessons | Duman A..
mon | 12:00 | 12:50 | PS52-EN-L97 | Probability and Statistics | 101L (Korkem Campus) | Lectures | Shayakhmetov A.S
mon | 13:05 | 13:55 | PS52-EN-L97 | Probability and Statistics | 101L (Korkem Campus) | Lectures | Shayakhmetov A.S
tue | 08:00 | 08:50 | WEBT(BACKE)52-EN-L41 | WEB Technologies 2 (Back End) | 205L (Korkem Campus) | Lectures | Gabdullin A.R.
tue | 09:00 | 09:50 | WEBT(BACKE)52-EN-L41 | WEB Technologies 2 (Back End) | 205L (Korkem Campus) | Lectures | Gabdullin A.R.
wed | 09:00 | 09:50 | LCS52-EN-L15 | Logic in computer science | 301L (Korkem Campus) | Lectures | Abutalipov .S.U
wed | 10:00 | 10:50 | WEBT(BACKE)52-EN-P84 | WEB Technologies 2 (Back End) | 209K (Korkem Campus) | Practice lessons | Amantayev D.B
wed | 11:00 | 11:50 | WEBT(BACKE)52-EN-P84 | WEB Technologies 2 (Back End) | 209K (Korkem Campus) | Practice lessons | Amantayev D.B
wed | 12:00 | 12:50 | PS52-EN-P182 | Probability and Statistics | 302P (Korkem Campus) | Practice lessons | Shayakhmetov A.S
wed | 13:05 | 13:55 | PS52-EN-P182 | Probability and Statistics | 302P (Korkem Campus) | Practice lessons | Shayakhmetov A.S
thu | 13:05 | 13:55 | CM52-EN-P87 | Computational Mathematics| C1.2.227P (Main Campus) | Practice lessons | Kaiyrkhan N.
thu | 14:00 | 14:50 | CM52-EN-P87 | Computational Mathematics| C1.2.227P (Main Campus) | Practice lessons | Kaiyrkhan N.
thu | 16:00 | 16:50 | WEBT(BACKE)52-EN-P84 | WEB Technologies 2 (Back End) | C1.1.348K (Main Campus) | Practice lessons | Amantayev D.B
fri | 12:00 | 12:50 | CM52-EN-P87 | Computational Mathematics| C1.3.319 (Main Campus) | Practice lessons | Kaiyrkhan N.
fri | 13:05 | 13:55 | OS52-EN-P484 | Operating Systems | C1.1.360K (Main Campus) | Practice lessons | Yessentay N..
fri | 14:00 | 14:50 | OS52-EN-P484 | Operating Systems | C1.1.360K (Main Campus) | Practice lessons | Yessentay N..
fri | 16:00 | 16:50 | K(RUSSIAN)L51-RU-P552 | Kazakh (Russian) Language | C1.2.232P (Main Campus) | Practice lessons | Maibalayeva A.
fri | 17:00 | 17:50 | K(RUSSIAN)L51-RU-P552 | Kazakh (Russian) Language | C1.2.232P (Main Campus) | Practice lessons | Maibalayeva A.
sat | 15:00 | 15:50 | OS52-EN-P484 | Operating Systems | C1.1.360K (Main Campus) | Practice lessons | Yessentay N..
sat | 16:00 | 16:50 | PS52-EN-L97 | Probability and Statistics | C1.3.365L (Main Campus) | Lectures | Shayakhmetov A.S
`;

module.exports = LINES.trim().split('\n').map((line, index) => {
  const [day, start, end, code, subject, room, type, teacher] = line.split(' | ');
  return { id: `default-${index + 1}`, day, start, end, code, subject, room, type, teacher };
});
