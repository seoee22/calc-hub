/* 계산기 허브 — app.js  (외부 전송·저장 없음: 모든 계산은 브라우저 안에서만) */
(function () {
  'use strict';

  /* ---------- 공통 유틸 ---------- */
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  var wonNum = function (n) { return Math.round(n).toLocaleString('ko-KR'); };
  var won = function (n) { return wonNum(n) + '원'; };
  var wonN = function (n) { return '−' + won(Math.abs(n)); };
  var esc = function (s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  };
  var line = function (k, v, cls) {
    return '<div class="line ' + (cls || '') + '"><span class="k">' + k + '</span><span class="v">' + v + '</span></div>';
  };
  var numOf = function (id) {
    var el = document.getElementById(id);
    if (!el) return 0;
    var n = parseFloat(String(el.value).replace(/,/g, ''));
    return isFinite(n) ? n : 0;
  };
  var floor10 = function (n) { return Math.floor(n / 10) * 10; };
  var fmtInput = function (el) {
    var isDec = el.dataset.fmt === 'dec';
    var raw0 = el.value;
    var caret = (typeof el.selectionStart === 'number') ? el.selectionStart : raw0.length;
    var re = isDec ? /[0-9.]/ : /[0-9]/;
    var digitsBefore = raw0.slice(0, caret).replace(isDec ? /[^0-9.]/g : /[^0-9]/g, '').length;
    var raw = raw0.replace(/,/g, '');
    if (isDec) {
      raw = raw.replace(/[^0-9.]/g, '');
      var parts = raw.split('.');
      raw = parts.shift() + (parts.length ? '.' + parts.join('').slice(0, 3) : '');
    } else {
      raw = raw.replace(/[^0-9]/g, '');
    }
    if (raw === '') { el.value = ''; return; }
    var out;
    if (isDec) {
      var seg = raw.split('.');
      var a = seg[0] === '' ? '0' : Number(seg[0]).toLocaleString('ko-KR');
      out = a + (raw.indexOf('.') >= 0 ? '.' + (seg[1] || '') : '');
    } else {
      out = Number(raw).toLocaleString('ko-KR');
    }
    if (out !== el.value) {
      el.value = out;
      if (document.activeElement === el) {
        var count = 0, pos = out.length;
        for (var i = 0; i < out.length; i++) {
          if (re.test(out[i])) { count++; if (count === digitsBefore) { pos = i + 1; break; } }
        }
        if (digitsBefore === 0) pos = 0;
        try { el.setSelectionRange(pos, pos); } catch (e) { /* noop */ }
      }
    }
  };

  /* =========================================================
     01. 연말정산 카드공제 (조세특례제한법 §126의2, 2026년 귀속)
     ========================================================= */
  function cardCalc(G, cc, db, tm, pt, cul, children) {
    var over7 = G > 70000000;
    var culEff = over7 ? 0 : cul;
    var thr = G * 0.25;
    var total = cc + db + tm + pt + culEff;
    var out = { over7: over7, culEff: culEff, thr: thr, total: total, below: false, remaining: 0,
      ded: 0, base: 0, extra: 0, thrCut: 0, limitBase: 0, extraPool: 0, extraCap: 0, excess: 0 };
    if (G <= 0) return out;
    if (total <= thr) { out.below = true; out.remaining = thr - total; return out; }
    var mid = cc + db + culEff;
    var d, cut;
    if (thr <= cc) {
      d = (cc - thr) * 0.15 + db * 0.30 + culEff * 0.30 + tm * 0.40 + pt * 0.40;
      cut = thr * 0.15;
    } else if (thr <= mid) {
      d = (mid - thr) * 0.30 + tm * 0.40 + pt * 0.40;
      cut = cc * 0.15 + (thr - cc) * 0.30;
    } else {
      d = (tm + pt - (thr - mid)) * 0.40;
      cut = cc * 0.15 + (db + culEff) * 0.30 + (thr - cc - db - culEff) * 0.40;
    }
    if (d < 0) d = 0;
    out.base = d;
    out.thrCut = cut;
    var lb, ec;
    if (!over7) {
      lb = 3000000 + (children === 0 ? 0 : children === 1 ? 500000 : 1000000);
      ec = 3000000;
    } else {
      lb = 2500000 + (children === 0 ? 0 : children === 1 ? 250000 : 500000);
      ec = 2000000;
    }
    out.limitBase = lb;
    out.extraCap = ec;
    out.extraPool = tm * 0.40 + pt * 0.40 + (over7 ? 0 : culEff * 0.30);
    if (d <= lb) { out.ded = d; out.extra = 0; }
    else {
      out.excess = d - lb;
      out.extra = Math.min(d - lb, out.extraPool, ec);
      out.ded = lb + out.extra;
    }
    out.ded = Math.floor(out.ded);
    out.base = Math.floor(out.base);
    out.thrCut = Math.floor(out.thrCut);
    out.extra = Math.floor(out.extra);
    out.excess = Math.floor(out.excess);
    return out;
  }

  /* 과세표준·한계세율 간이 추정 (절세 효과 미리보기용) */
  function marginalRate(G) {
    var wd;
    if (G <= 5000000) wd = G * 0.7;
    else if (G <= 15000000) wd = 3500000 + (G - 5000000) * 0.4;
    else if (G <= 45000000) wd = 7500000 + (G - 15000000) * 0.15;
    else if (G <= 100000000) wd = 12000000 + (G - 45000000) * 0.05;
    else wd = 14750000 + (G - 100000000) * 0.02;
    wd = Math.min(wd, 20000000);
    var m = G / 12;
    var penBase = Math.min(Math.max(Math.floor(m / 1000) * 1000, 410000), 6590000);
    var pen = floor10(penBase * 5 / 100) * 12;
    var base = G - wd - pen - 1500000;
    var brackets = [[14000000, 0.06], [50000000, 0.15], [88000000, 0.24], [150000000, 0.35],
      [300000000, 0.38], [500000000, 0.40], [1000000000, 0.42], [Infinity, 0.45]];
    for (var i = 0; i < brackets.length; i++) if (base <= brackets[i][0]) return { base: Math.max(0, base), rate: brackets[i][1] };
    return { base: Math.max(0, base), rate: 0.45 };
  }

  function computeCard() {
    var box = $('#res-card');
    var G = numOf('c-gross'), cc = numOf('c-cc'), db = numOf('c-db'), tm = numOf('c-tm'), pt = numOf('c-pt'), cul = numOf('c-cul');
    var ch = Number($('#c-child').value) || 0;
    if (G <= 0) {
      box.innerHTML = '<div class="res-top"><span class="res-label">예상 카드 소득공제액</span><strong class="res-value">0<small>원</small></strong></div>' +
        '<p class="res-note">연간 총급여액을 입력하면 계산돼요.</p>';
      return;
    }
    var r = cardCalc(G, cc, db, tm, pt, cul, ch);
    var chLabel = ch === 0 ? '자녀 없음' : ch === 1 ? '자녀 1명' : '자녀 2명 이상';
    var html = '';
    if (r.below) {
      html += '<div class="res-top"><span class="res-label">예상 카드 소득공제액</span><strong class="res-value">0<small>원</small></strong><span class="res-tag warn">아직 25% 문턱 미달</span></div>';
      html += '<div class="res-lines">' +
        line('총급여 25% 문턱 (최저사용금액)', won(r.thr)) +
        line('카드·현금 사용액 합계', won(r.total)) +
        line('문턱까지 남은 금액', won(r.remaining), 'total') +
        '</div>';
      html += '<p class="res-note">총급여의 <strong>25%(' + won(r.thr) + ')</strong>를 넘게 써야 소득공제가 시작돼요. 지금까지 쓴 금액은 ' + won(r.total) + '이에요.</p>';
      if (r.over7 && cul > 0) html += '<p class="res-note">총급여 7천만원을 넘으면 도서·공연·문화체육 30% 우대는 적용되지 않아요. 결제 수단(신용카드 또는 체크·현금) 칸에 합산해 주세요.</p>';
      box.innerHTML = html;
      return;
    }
    var over = r.excess > 0;
    html += '<div class="res-top"><span class="res-label">예상 카드 소득공제액</span><strong class="res-value">' + won(r.ded) + '</strong>' +
      '<span class="res-tag ' + (over ? 'ok' : '') + '">' + (over ? '한도 + 추가한도 반영' : '한도 이내') + ' · 2026년 귀속 기준</span></div>';
    html += '<div class="res-lines">';
    html += line('총급여 25% 문턱 (최저사용금액)', won(r.thr));
    html += line('카드·현금 사용액 합계', won(r.total));
    html += line('문턱 초과 사용액', won(r.total - r.thr), 'total');
    html += '<hr class="divider">';
    html += line('신용카드 15%', won(cc * 0.15));
    html += line('체크카드·현금영수증 30%', won(db * 0.30));
    if (tm > 0) html += line('전통시장 40%', won(tm * 0.40));
    if (pt > 0) html += line('대중교통 40%', won(pt * 0.40));
    if (!r.over7 && cul > 0) html += line('도서·공연·문화체육 30%', won(cul * 0.30));
    html += line('− 문턱(최저사용금액) 차감', wonN(r.thrCut), 'minus');
    html += line('한도 적용 전 공제액', won(r.base), 'total');
    html += line('기본한도 (' + chLabel + ')', won(r.limitBase));
    if (over) {
      html += line('기본한도 초과액', won(r.excess), 'sub');
      html += line('추가한도 적용 (전통시장·대중교통' + (r.over7 ? '' : '·문화체육') + ')', '+' + won(r.extra), 'plus');
      var poolLeft = Math.min(r.excess, r.extraPool, r.extraCap);
      if (poolLeft < r.excess) html += line('한도에 걸려 공제되지 않은 금액', won(r.excess - poolLeft), 'sub');
    } else {
      html += line('기본한도 여유', won(r.limitBase - r.base), 'sub');
    }
    html += line('최종 카드 소득공제액', won(r.ded), 'total');
    html += '</div>';

    var mr = marginalRate(G);
    var save = r.ded * mr.rate * 1.1;
    html += '<p class="res-note"><strong>예상 절세 효과 약 ' + won(save) + '</strong> — 과세표준 약 ' + won(mr.base) + '·세율 ' + Math.round(mr.rate * 100) + '% 구간 가정(지방소득세 포함). 소득공제는 세금을 돌려주는 금액이 아니라 세금을 매기는 기준 금액을 줄여 주는 금액이에요.</p>';
    if (r.over7 && cul > 0) html += '<p class="res-note">총급여 7천만원을 넘으면 도서·공연·문화체육 30% 우대는 적용되지 않아 입력한 문화체육 사용액은 계산에서 빠졌어요. 결제 수단 칸에 합산해 주세요.</p>';
    if (over && r.extra > 0) html += '<p class="res-note">한도를 넘어도 전통시장·대중교통' + (r.over7 ? '' : '·문화체육') + ' 공제액은 추가한도(' + won(r.extraCap) + ')까지 더 공제돼요.</p>';
    box.innerHTML = html;
  }

  /* =========================================================
     02. 급여·4대보험 실수령액 (2027년 1월 급여분)
     ========================================================= */
  function monthlyTaxTable(salary, fam) {
    var idx = Math.min(Math.max(fam, 1), 11) - 1;
    var TT = window.TAX_TABLE;
    if (!TT) return 0;
    if (salary < 770000) return 0;
    if (salary < 1500000) return TT.ROWS[Math.floor((salary - 770000) / 5000)][idx];
    if (salary < 3000000) return TT.ROWS[146 + Math.floor((salary - 1500000) / 10000)][idx];
    if (salary < 10000000) return TT.ROWS[296 + Math.floor((salary - 3000000) / 20000)][idx];
    if (salary === 10000000) return TT.BASE_10M[idx];
    var t = TT.BASE_10M[idx];
    if (salary <= 14000000) t += Math.floor((salary - 10000000) * 0.98 * 0.35) + 25000;
    else if (salary <= 28000000) t += 1397000 + Math.floor((salary - 14000000) * 0.98 * 0.38);
    else if (salary <= 30000000) t += 6610600 + Math.floor((salary - 28000000) * 0.98 * 0.40);
    else if (salary <= 45000000) t += 7394600 + Math.floor((salary - 30000000) * 0.40);
    else if (salary <= 87000000) t += 13394600 + Math.floor((salary - 45000000) * 0.42);
    else t += 31034600 + Math.floor((salary - 87000000) * 0.45);
    return t;
  }
  function childMonthlyCredit(n) {
    if (n <= 0) return 0;
    if (n === 1) return 20830;
    if (n === 2) return 45830;
    return 45830 + (n - 2) * 33330;
  }

  function computeSalary() {
    var box = $('#res-salary');
    var gross = numOf('s-gross'), nontax = numOf('s-nontax');
    var fam = Number($('#s-family').value) || 1;
    var kids = Number($('#s-child').value) || 0;
    var raised = $('#s-unemp').checked;
    if (gross <= 0) {
      box.innerHTML = '<div class="res-top"><span class="res-label">월 실수령액 (약)</span><strong class="res-value">0<small>원</small></strong></div><p class="res-note">월 급여를 입력하면 계산돼요.</p>';
      return;
    }
    var base = Math.max(0, gross - nontax);
    var penBase = Math.min(Math.max(Math.floor(base / 1000) * 1000, 410000), 6590000);
    var pension = Math.floor(penBase * 5 / 100 / 10) * 10;
    var hRaw = Math.floor(base * 3595 / 100000);
    var health = Math.min(floor10(hRaw), 4591740);
    var care = floor10(Math.floor(health * 1390 / 10000));
    var unemp = floor10(Math.floor(base * (raised ? 100 : 90) / 10000));
    var rawTax = monthlyTaxTable(base, fam);
    var tax = Math.max(0, rawTax - childMonthlyCredit(kids));
    var local = floor10(tax * 0.1);
    var total = pension + health + care + unemp + tax + local;
    var net = gross - total;
    var pct = (total / gross * 100).toFixed(1);
    var minWage = 2236300;

    var html = '<div class="res-top"><span class="res-label">월 실수령액 (약)</span><strong class="res-value">' + won(net) + '</strong>';
    html += '<span class="res-tag ' + (base < minWage ? 'warn' : 'ok') + '">' + (base < minWage ? '2027 최저임금 월 환산액 미만' : '2027년 1월 급여분 기준') + '</span></div>';
    html += '<div class="res-lines">';
    html += line('월 급여 (세전)', won(gross));
    if (nontax > 0) html += line('  └ 비과세 (과세 제외)', won(nontax), 'sub');
    html += line('− 국민연금 (5.0%)', wonN(pension), 'minus');
    html += line('− 건강보험 (3.595%)', wonN(health), 'minus');
    html += line('− 장기요양 (건보료의 13.90%)', wonN(care), 'minus');
    html += line('− 고용보험 (' + (raised ? '1.0%' : '0.9%') + ')', wonN(unemp), 'minus');
    html += line('− 소득세 (간이세액표 · 가족 ' + fam + '명)', wonN(tax), 'minus');
    html += line('− 지방소득세 (10%)', wonN(local), 'minus');
    html += line('총 공제액', won(total) + ' <small>(' + pct + '%)</small>', 'total');
    html += line('연간 실수령액 (×12)', won(net * 12), 'total');
    html += '</div>';

    if (base < minWage) {
      html += '<p class="res-note"><strong>2027년 최저임금</strong> 시간급 10,700원 · 월 환산 2,236,300원(주 40시간·209시간 기준)보다 입력한 과세급여가 낮아요. 주 40시간 미만 단시간 근무라면 정상일 수 있어요.</p>';
    }
    if (base > 6590000) html += '<p class="res-note">국민연금은 기준소득월액 <strong>상한 659만원</strong>(2026.7~2027.6 기준)으로 계산했어요.</p>';
    if (hRaw > 4591740) html += '<p class="res-note">건강보험료는 2026년 고시 <strong>본인 몫 상한(월 4,591,740원)</strong>이 적용됐어요.</p>';
    html += '<p class="res-note"><strong>적용 요율 (2027년 1월 급여분)</strong> — 국민연금 10%(근로자 5.0%) · 건강보험 7.19%(근로자 3.595%) · 장기요양 건보료의 13.90% · 고용보험 실업급여 ' + (raised ? '2.0%(근로자 1.0%, 인상안)' : '1.8%(근로자 0.9%, 현행)') + '.</p>';
    html += '<p class="res-note">소득세는 국세청 <strong>근로소득 간이세액표(2026.2.27. 개정)</strong>의 공제대상가족 ' + fam + '명·8~20세 자녀 ' + (kids === 3 ? '3명 이상' : kids + '명') + ' 기준이에요. 연말정산(의료비·교육비·연금저축 등)에 따라 달라질 수 있어요.</p>';
    if (!raised) html += '<p class="res-note">고용보험 실업급여 2.0% 인상 시행령은 2026-12-28 기준 공포 전이라 현행 0.9%로 계산했어요. 공포되면 위 체크박스를 켜 보세요.</p>';
    box.innerHTML = html;
  }

  /* =========================================================
     03. 스마트스토어·쿠팡 셀러 마진
     ========================================================= */
  function ceil10(n) { return Math.ceil(n / 10) * 10; }
  function computeMargin() {
    var box = $('#res-margin');
    var price = numOf('m-price'), cost = numOf('m-cost'), feePct = numOf('m-fee'), ship = numOf('m-ship'),
      pack = numOf('m-pack'), etc = numOf('m-etc'), retPct = numOf('m-return'), targetPct = numOf('m-target'),
      qty = numOf('m-qty'), vatGeneral = $('#m-vat').checked;
    if (price <= 0) {
      box.innerHTML = '<div class="res-top"><span class="res-label">건당 순이익</span><strong class="res-value">0<small>원</small></strong></div><p class="res-note">판매가를 입력하면 계산돼요.</p>';
      return;
    }
    var feeRate = feePct / 100, retRate = retPct / 100, tgt = targetPct / 100;
    var vat = vatGeneral ? price - price / 1.1 : 0;
    var fee = price * feeRate;
    var ret = price * retRate;
    var fixed = cost + ship + pack + etc;
    var profit = price - vat - fee - ret - fixed;
    var k = vatGeneral ? 10 / 11 : 1;
    var denom = k - feeRate - retRate;
    var be = denom > 0 ? fixed / denom : null;
    var tdenom = denom - tgt;
    var tprice = (tdenom > 0) ? fixed / tdenom : null;
    var marginRate = profit / price * 100;

    var html = '<div class="res-top"><span class="res-label">건당 순이익</span><strong class="res-value' + (profit < 0 ? ' neg' : '') + '">' + won(profit) + '</strong>' +
      '<span class="res-tag ' + (marginRate < 0 ? 'warn' : 'ok') + '">마진율 ' + marginRate.toFixed(1) + '%</span></div>';
    html += '<div class="res-lines">';
    html += line('판매가 (고객 결제금액)', won(price));
    if (vatGeneral) html += line('− 부가세 (판매가의 10/110)', wonN(vat), 'minus');
    html += line('− 플랫폼 수수료 (' + feePct + '%)', wonN(fee), 'minus');
    html += line('− 반품·교환 충당 (' + retPct + '%)', wonN(ret), 'minus');
    html += line('− 상품 매입원가', wonN(cost), 'minus');
    html += line('− 판매자 부담 배송비', wonN(ship), 'minus');
    html += line('− 포장·재료비', wonN(pack), 'minus');
    if (etc !== 0) html += line('− 기타 비용', wonN(etc), 'minus');
    html += line('건당 순이익', won(profit), 'total');
    html += '<hr class="divider">';
    html += line('손익분기 판매가 (순이익 0원)', be !== null ? '약 ' + won(ceil10(be)) : '계산 불가');
    html += line('목표 마진 ' + targetPct + '% 판매가', tprice !== null ? '약 ' + won(ceil10(tprice)) : '목표 마진율이 너무 높아요');
    html += line('월 ' + wonNum(qty) + '건 판매 시 순이익', won(profit * qty), 'total');
    html += '</div>';
    html += '<p class="res-note">수수료율 기본값은 2026년 12월 공개 요금 안내 기준 예시예요 — 스마트스토어 판매수수료 3%(부가세 포함) + Npay 1.947%(영세), 쿠팡 카테고리 10.8%(부가세 별도)×1.1=11.88%. <strong>실제 정산서의 수수료율</strong>로 바꿔 보세요.</p>';
    html += '<p class="res-note">일반과세자는 판매가에 포함된 부가세(10/110)를 빼고 계산해요. 간이과세·면세 사업자는 체크를 끄세요. 쿠팡 서비스 이용료(월 매출 100만원 이상 시 월 55,000원) 같은 고정비는 기타 비용에 배분해 넣어 주세요.</p>';
    box.innerHTML = html;
  }

  /* =========================================================
     04. 교대근무 통상시급·특근수당 (근로기준법 §56)
     ========================================================= */
  function computeShift() {
    var box = $('#res-shift');
    var pay = numOf('w-pay'), hours = numOf('w-hours') || 209;
    var ot = numOf('w-ot'), night = numOf('w-night'), h8 = numOf('w-h8'), hex = numOf('w-hex');
    if (pay <= 0 || hours <= 0) {
      box.innerHTML = '<div class="res-top"><span class="res-label">특근수당 합계 (월)</span><strong class="res-value">0<small>원</small></strong></div><p class="res-note">월 통상임금을 입력하면 계산돼요.</p>';
      return;
    }
    var hourly = pay / hours;
    var otPay = hourly * 1.5 * ot;
    var nightPay = hourly * 0.5 * night;
    var h8Pay = hourly * 1.5 * h8;
    var hexPay = hourly * 2.0 * hex;
    var total = otPay + nightPay + h8Pay + hexPay;
    var grand = pay + total;
    var fnum = function (n) { return Number(n.toFixed(2)).toLocaleString('ko-KR'); };

    var html = '<div class="res-top"><span class="res-label">특근수당 합계 (월)</span><strong class="res-value">' + won(total) + '</strong>' +
      '<span class="res-tag">통상시급 ' + won(hourly) + '</span></div>';
    html += '<div class="res-lines">';
    html += line('통상시급 (월 통상임금 ÷ ' + fnum(hours) + '시간)', won(hourly));
    html += line('연장근로 ' + fnum(ot) + '시간 × 1.5배', won(otPay));
    html += line('야간근로 가산 ' + fnum(night) + '시간 × 0.5배', won(nightPay));
    html += line('휴일근로 8시간 이내 ' + fnum(h8) + '시간 × 1.5배', won(h8Pay));
    html += line('휴일근로 8시간 초과 ' + fnum(hex) + '시간 × 2.0배', won(hexPay));
    html += line('특근수당 합계', won(total), 'total');
    html += line('월 총 지급액 (통상임금 + 특근수당)', won(grand), 'total');
    html += '</div>';
    html += '<p class="res-note">근로기준법 제56조: 연장·야간(22~06시)·휴일근로는 통상시급의 50% 이상 가산, 휴일근로 8시간을 넘는 부분은 100% 가산이에요. <strong>상시근로자 5명 이상 사업장</strong>에 적용돼요.</p>';
    html += '<p class="res-note">통상임금에 어떤 수당을 포함할지, 포괄임금제인지에 따라 결과가 달라질 수 있어요. 회사 취업규칙·임금협약과 노무 상담으로 확인하세요.</p>';
    box.innerHTML = html;
  }

  /* =========================================================
     05. 전세 vs 월세 실질 주거비
     ========================================================= */
  function computeHousing() {
    var box = $('#res-housing');
    var months = Math.max(1, numOf('h-months') || 24);
    var depRatePct = numOf('h-rate');
    var depRate = depRatePct / 100;
    var jratePct = numOf('h-jrate');
    var jdep = numOf('h-jdep'), jloan = numOf('h-jloan'), jrate = jratePct / 100, jmaint = numOf('h-jmaint'), jmove = numOf('h-jmove');
    var wdep = numOf('h-wdep'), rent = numOf('h-rent'), wmaint = numOf('h-wmaint'), wmove = numOf('h-wmove');
    var creditRate = Number($('#h-credit').value) || 0;
    if (jdep <= 0 && rent <= 0) {
      box.innerHTML = '<div class="res-top"><span class="res-label">월 실질 주거비 비교</span><strong class="res-value mid">조건을 입력해 주세요</strong></div><p class="res-note">전세 보증금 또는 월세를 입력하면 비교해 드려요.</p>';
      return;
    }
    var own = Math.max(0, jdep - jloan);
    var jInt = jloan * jrate / 12;
    var jOpp = own * depRate / 12;
    var jMoveM = jmove / months;
    var jTotal = jInt + jOpp + jmaint + jMoveM;
    var wOpp = wdep * depRate / 12;
    var wMoveM = wmove / months;
    var creditAnnual = Math.min(rent * 12, 14000000) * creditRate;
    var wCreditM = creditAnnual / 12;
    var wTotal = rent + wOpp + wmaint + wMoveM - wCreditM;
    var diff = wTotal - jTotal; /* >0: 전세가 유리 */
    var conv = (jdep > wdep) ? (rent * 12) / (jdep - wdep) * 100 : null;

    var html = '';
    if (Math.abs(diff) < 5000) {
      html += '<div class="res-top"><span class="res-label">월 실질 주거비 비교</span><strong class="res-value mid">두 조건이 거의 비슷해요</strong></div>';
    } else if (diff > 0) {
      html += '<div class="res-top"><span class="res-label">월 실질 주거비 비교</span><strong class="res-value mid">전세가 월 ' + won(diff) + ' 더 저렴</strong><span class="res-tag ok">월 실질 주거비 차이</span></div>';
    } else {
      html += '<div class="res-top"><span class="res-label">월 실질 주거비 비교</span><strong class="res-value mid">월세가 월 ' + won(-diff) + ' 더 저렴</strong><span class="res-tag ok">월 실질 주거비 차이</span></div>';
    }
    html += '<div class="res-lines">';
    html += line('전세 · 월 실질 주거비', won(jTotal), 'total');
    html += line('전세대출 이자 (' + wonNum(jloan) + '원 × ' + jratePct + '%)', won(jInt), 'sub');
    html += line('보증금 기회비용 (' + wonNum(own) + '원 × ' + depRatePct + '%)', won(jOpp), 'sub');
    html += line('월 관리비', won(jmaint), 'sub');
    html += line('이사·중개비 상각 (' + months + '개월)', won(jMoveM), 'sub');
    html += line('월세 · 월 실질 주거비', won(wTotal), 'total');
    html += line('월세', won(rent), 'sub');
    html += line('보증금 기회비용 (' + wonNum(wdep) + '원 × ' + depRatePct + '%)', won(wOpp), 'sub');
    html += line('월 관리비', won(wmaint), 'sub');
    html += line('이사·중개비 상각 (' + months + '개월)', won(wMoveM), 'sub');
    if (creditRate > 0) html += line('월세 세액공제 (월 환산, 연 ' + won(creditAnnual) + ')', wonN(wCreditM), 'sub');
    html += '<hr class="divider">';
    html += line(months + '개월 총 비용 차이', won(Math.abs(diff) * months) + (diff > 0 ? ' (전세 유리)' : diff < 0 ? ' (월세 유리)' : ''));
    if (conv !== null) html += line('전월세 전환율', conv.toFixed(2) + '%');
    html += '</div>';

    if (conv !== null) {
      if (conv > jratePct) {
        html += '<p class="res-note"><strong>전월세 전환율 ' + conv.toFixed(2) + '% &gt; 전세대출 금리 ' + jratePct + '%</strong> — 이 조건에서는 전세가 유리한 구조예요. 전환율은 연간 월세 ÷ (전세보증금 − 월세보증금)으로 계산해요.</p>';
      } else {
        html += '<p class="res-note"><strong>전월세 전환율 ' + conv.toFixed(2) + '% ≤ 전세대출 금리 ' + jratePct + '%</strong> — 이 조건에서는 월세 쪽이 유리할 수 있어요.</p>';
      }
    } else if (jdep > 0 && wdep > 0) {
      html += '<p class="res-note">전세 보증금이 월세 보증금보다 커야 전월세 전환율을 계산할 수 있어요.</p>';
    }
    if (jloan > jdep) html += '<p class="res-note">전세대출이 보증금보다 커요. 입력값을 확인해 주세요.</p>';
    html += '<p class="res-note">가정: 전세대출은 이자만 내는 만기일시상환, 자기자본은 예금 금리(' + depRatePct + '%)로 운용했을 때의 기회비용으로 계산했어요. 월세 세액공제는 무주택 세대주·주택 요건 충족 시 <strong>2027년 1월 1일 이후 내는 월세부터 연 1,400만원 한도</strong> 기준이에요.</p>';
    box.innerHTML = html;
  }

  /* =========================================================
     06. 월 구독·고정비 연간 누수
     ========================================================= */
  var SUBS_SEED = [
    { name: 'OTT 구독', amt: '17,000' },
    { name: '음악 스트리밍', amt: '10,900' },
    { name: '멤버십', amt: '7,900' },
    { name: '클라우드 저장소', amt: '11,000' },
    { name: '헬스장', amt: '60,000' }
  ];

  function makeSubsRow(name, amt) {
    var row = document.createElement('div');
    row.className = 'subs-row';
    row.innerHTML = '<input type="text" class="subs-name" placeholder="항목 이름 (예: OTT)" maxlength="24" value="' + esc(name || '') + '" aria-label="구독 항목 이름">' +
      '<div class="input-wrap"><input type="text" class="subs-amt" data-fmt="int" inputmode="numeric" placeholder="0" value="' + esc(amt || '') + '" aria-label="월 금액"><span class="suffix">원</span></div>' +
      '<button type="button" class="subs-del" aria-label="이 항목 삭제">×</button>';
    return row;
  }

  function addSubsRow(name, amt, focus) {
    var rows = $('#subs-rows');
    var row = makeSubsRow(name, amt);
    rows.appendChild(row);
    if (focus) $('.subs-name', row).focus();
    return row;
  }

  function computeSubs() {
    var box = $('#res-subs');
    var rows = $$('.subs-row', $('#subs-rows'));
    var items = [];
    rows.forEach(function (row) {
      var name = $('.subs-name', row).value.trim();
      var amt = parseFloat(String($('.subs-amt', row).value).replace(/,/g, '')) || 0;
      if (name === '' && amt === 0) return;
      items.push({ name: name || '이름 없는 항목', amt: amt });
    });
    var monthly = items.reduce(function (s, it) { return s + it.amt; }, 0);
    if (items.length === 0 || monthly <= 0) {
      box.innerHTML = '<div class="res-top"><span class="res-label">연간 누수 금액</span><strong class="res-value">0<small>원</small></strong></div><p class="res-note">항목 이름과 월 금액을 입력하면 계산돼요.</p>';
      return;
    }
    var annual = monthly * 12;
    var sorted = items.slice().sort(function (a, b) { return b.amt - a.amt; });
    var top = sorted[0];
    var top2 = sorted.slice(0, 2).reduce(function (s, it) { return s + it.amt; }, 0);

    var html = '<div class="res-top"><span class="res-label">연간 누수 금액</span><strong class="res-value">' + won(annual) + '</strong>' +
      '<span class="res-tag warn">월 ' + won(monthly) + '</span></div>';
    html += '<div class="res-lines">';
    html += line('월 합계 (' + items.length + '개 항목)', won(monthly));
    html += line('1년 합계 (×12)', won(annual), 'total');
    html += line('하루로 환산하면', won(annual / 365));
    html += line('10년 누적', won(annual * 10), 'total');
    html += '<hr class="divider">';
    html += line('가장 큰 항목', esc(top.name) + ' · ' + won(top.amt) + ' (' + (top.amt / monthly * 100).toFixed(0) + '%)');
    html += line('가장 큰 항목 1개 해지 시', '연 ' + won(top.amt * 12) + ' 절약', 'plus');
    html += line('상위 2개 해지 시', '연 ' + won(top2 * 12) + ' 절약', 'plus');
    html += '</div>';
    html += '<div class="bar-list">';
    sorted.forEach(function (it, i) {
      var w = Math.max(2, Math.round(it.amt / top.amt * 100));
      html += '<div class="bar-item"><div class="bi-top"><b>' + esc(it.name) + '</b><span>' + won(it.amt) + ' / 월 · 연 ' + won(it.amt * 12) + '</span></div>' +
        '<div class="bar-track"><div class="bar-fill' + (i === 0 ? ' top' : '') + '" style="width:' + w + '%"></div></div></div>';
    });
    html += '</div>';
    html += '<p class="res-note">구독료·고정비는 금액이 작아 보여도 1년이면 큰돈이 돼요. 위에서 가장 큰 항목부터 정리해 보세요.</p>';
    box.innerHTML = html;
  }

  /* ---------- 이벤트 연결 ---------- */
  var CALC = { card: computeCard, salary: computeSalary, margin: computeMargin, shift: computeShift, housing: computeHousing, subs: computeSubs };

  function handleField(el) {
    var sec = el.closest ? el.closest('[data-calc]') : null;
    if (!sec) return;
    var fn = CALC[sec.id];
    if (fn) fn();
  }

  document.addEventListener('input', function (e) {
    var el = e.target;
    if (el.matches && el.matches('input[data-fmt]')) fmtInput(el);
    handleField(el);
  });
  document.addEventListener('change', function (e) {
    handleField(e.target);
  });

  /* 채널 프리셋 → 수수료율 */
  var chSel = $('#m-channel');
  chSel.addEventListener('change', function () {
    if (chSel.value !== 'custom') {
      var fee = $('#m-fee');
      fee.value = chSel.value;
      fmtInput(fee);
    }
    computeMargin();
  });
  $('#m-fee').addEventListener('input', function () {
    var v = String($('#m-fee').value).replace(/,/g, '');
    var match = false;
    $$('option', chSel).forEach(function (o) { if (o.value === v) match = true; });
    chSel.value = match ? v : 'custom';
  });

  /* 구독료 행 추가/삭제 */
  $('#subs-add').addEventListener('click', function () {
    addSubsRow('', '', true);
  });
  $('#subs-clear').addEventListener('click', function () {
    $('#subs-rows').innerHTML = '';
    addSubsRow('', '', true);
    computeSubs();
  });
  $('#subs-rows').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.subs-del') : null;
    if (!btn) return;
    var row = btn.closest('.subs-row');
    row.parentNode.removeChild(row);
    if ($$('.subs-row', $('#subs-rows')).length === 0) addSubsRow('', '', false);
    computeSubs();
  });

  /* ---------- 초기화 ---------- */
  var rowsBox = $('#subs-rows');
  SUBS_SEED.forEach(function (it) { addSubsRow(it.name, it.amt, false); });

  /* 초기값도 콤마 포맷(이미 콤마) + 전체 계산 */
  Object.keys(CALC).forEach(function (k) { CALC[k](); });

  /* 스크롤스파이 (데스크톱 사이드 목차) */
  var navLinks = $$('.nav-link');
  var sections = ['card', 'salary', 'margin', 'shift', 'housing', 'subs'].map(function (id) { return document.getElementById(id); });
  if ('IntersectionObserver' in window && sections.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) {
          navLinks.forEach(function (a) { a.classList.toggle('active', a.getAttribute('href') === '#' + en.target.id); });
        }
      });
    }, { rootMargin: '-35% 0px -55% 0px', threshold: 0 });
    sections.forEach(function (s) { if (s) io.observe(s); });
  }
})();
