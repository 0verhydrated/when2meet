import test from 'node:test';
import assert from 'node:assert/strict';
import {meetingCardSvg,meetingShareHtml} from '../worker/share-preview.js';
const meeting={id:'a'.repeat(32),title:'<script>악성 & 약속</script>',start_date:'2026-12-03',end_date:'2027-02-02'};
test('shared cards escape titles, display slash dates and use a fixed app destination',()=>{
 const svg=meetingCardSvg(meeting),html=meetingShareHtml(meeting,'https://example.test/share','https://example.test/share?image=1');
 assert.match(svg,/2026\/12\/03 ~ 2027\/02\/02/);assert.doesNotMatch(svg,/<script>/);
 assert.match(html,/property="og:title" content="&lt;script&gt;/);
 assert.match(html,/property="og:image"/);assert.match(html,/location.replace\("https:\/\/0verhydrated.github.io\/when2meet\/\?meeting=a{32}"\)/);
});
