const escape = value => String(value).replace(/[&<>"']/g, character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character]);
const period = meeting => `${meeting.start_date.replaceAll('-', '/')} ~ ${meeting.end_date.replaceAll('-', '/')}`;
export function meetingCardSvg(meeting) {
  const lines = []; let line = '', width = 0;
  for (const character of meeting.title) {
    const units = /[\u0000-\u007f]/.test(character) ? .6 : 1;
    if (width + units > 20) { lines.push(line); line = ''; width = 0; }
    line += character; width += units;
  }
  if (line) lines.push(line);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630"><rect width="1200" height="630" fill="#fcfdfc"/><rect x="0" y="0" width="1200" height="14" fill="#287a46"/><g font-family="Noto Sans KR" fill="#20312b"><text x="64" y="76" font-size="28" fill="#287a46">When2Meet</text>${lines.slice(0,4).map((text,index)=>`<text x="64" y="${160+index*76}" font-size="58" font-weight="700">${escape(text)}</text>`).join('')}<text x="64" y="520" font-size="42">${escape(period(meeting))}</text><text x="64" y="578" font-size="28" fill="#566459">가능한 시간을 선택해 주세요</text></g></svg>`;
}
export function meetingShareHtml(meeting, shareUrl, imageUrl) {
  const target = 'https://0verhydrated.github.io/when2meet/?meeting=' + meeting.id;
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(meeting.title)} | When2Meet</title><meta property="og:type" content="website"><meta property="og:site_name" content="When2Meet"><meta property="og:title" content="${escape(meeting.title)}"><meta property="og:description" content="${escape(period(meeting))} · 가입 없이 가능한 시간을 알려주세요."><meta property="og:url" content="${escape(shareUrl)}"><meta property="og:image" content="${escape(imageUrl)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image"><meta name="robots" content="noindex"></head><body><h1>${escape(meeting.title)}</h1><p>${escape(period(meeting))}</p><a href="${escape(target)}">약속 참여하기</a><script>location.replace(${JSON.stringify(target)});</script></body></html>`;
}
