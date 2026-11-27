// Pre-Token Radar: the dashboard. Reads window.RADAR (written beside this page by main.ts), draws the board,
// the detail panel and the model page, and keeps the sandbox honest by recomputing the same arithmetic here.
(() => {
  const D = window.RADAR;
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  const state = {
    view: 'board',
    q: '',
    category: 'all',
    chain: 'all',
    floor: 0,
    sort: 'rank',
    picked: D.rows[0]?.slug ?? null,
    sandbox: { base: D.model.base_multiple, growth: D.model.growth_weight },
  };

  const usd = (n) => {
    if (n === null || n === undefined) return '—';
    if (Math.abs(n) >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
    if (Math.abs(n) >= 1e6) return `$${(n / 1e6).toFixed(0)}M`;
    if (Math.abs(n) >= 1e3) return `$${(n / 1e3).toFixed(0)}k`;
    return `$${Math.round(n)}`;
  };
  const pct = (n) => (n === null || n === undefined ? '—' : `${n > 0 ? '+' : ''}${n.toFixed(2)}%`);

  // The same arithmetic as lib/model.ts, recomputed here so the sandbox changes real ranks.
  function score(row, sandbox) {
    const growth = Math.min(D.model.growth_cap, Math.max(D.model.growth_floor, row.change_7d ?? 0));
    const growthMult = 1 + (growth / 100) * sandbox.growth;
    const base = row.tvl_usd * sandbox.base;
    const implied = Math.max(1, Math.round(base * growthMult * row.maturity_multiplier * row.breadth_multiplier * row.category_multiplier));
    return { growth, growthMult, base, implied };
  }

  function ranked() {
    const filtered = D.rows
      .filter((row) => row.tvl_usd >= Number(state.floor))
      .filter((row) => state.category === 'all' || row.category === state.category)
      .filter((row) => state.chain === 'all' || row.chains.includes(state.chain))
      .filter((row) => {
        if (!state.q) return true;
        const hay = `${row.name} ${row.category ?? ''} ${row.chains.join(' ')} ${row.slug}`.toLowerCase();
        return hay.includes(state.q.toLowerCase());
      })
      .map((row) => ({ row, ...score(row, state.sandbox) }));

    const by = {
      rank: (a, b) => b.implied - a.implied,
      tvl: (a, b) => b.row.tvl_usd - a.row.tvl_usd,
      growth: (a, b) => (b.row.change_7d ?? -999) - (a.row.change_7d ?? -999),
      age: (a, b) => (a.row.age_days ?? 1e9) - (b.row.age_days ?? 1e9),
      chains: (a, b) => b.row.chains.length - a.row.chains.length,
    }[state.sort];

    return filtered.sort((a, b) => by(a, b) || a.row.slug.localeCompare(b.row.slug));
  }

  function paintStamp() {
    $('stamp').textContent = `snapshot of ${D.as_of}: ${D.watchlist_size} watchlist protocols at $${(D.floor_usd / 1e6).toFixed(0)}M or more, plus ${D.early_size} smaller ones below the floor`;
    $('source-line').textContent = `Source: ${D.source}. Model ${D.model_version}: base multiple ${D.model.base_multiple}, growth weight ${D.model.growth_weight}, maturity floor ${D.model.maturity_floor}.`;
  }

  function paintFilters() {
    const cats = [...new Set(D.rows.map((r) => r.category).filter(Boolean))].sort();
    const chains = [...new Set(D.rows.flatMap((r) => r.chains))].sort();
    const cat = $('cat');
    const chain = $('chain');
    cat.textContent = '';
    chain.textContent = '';
    cat.append(new Option(`all categories (${cats.length})`, 'all'));
    chain.append(new Option(`all chains (${chains.length})`, 'all'));
    for (const c of cats) cat.append(new Option(c, c));
    for (const c of chains) chain.append(new Option(c, c));
  }

  function paintBoard() {
    const rows = ranked();
    const body = $('rows');
    body.textContent = '';
    const top = rows.slice(0, 200);
    top.forEach((item, index) => {
      const { row, implied } = item;
      const tr = el('tr');
      tr.className = row.slug === state.picked ? 'is-picked' : '';
      tr.tabIndex = 0;
      tr.addEventListener('click', () => { state.picked = row.slug; paintBoard(); paintDetail(); });
      tr.addEventListener('keydown', (event) => { if (event.key === 'Enter') tr.click(); });

      tr.append(el('td', 'num rank', String(index + 1)));
      const name = el('td', 'name');
      name.append(el('strong', null, row.name));
      name.append(el('small', null, row.listed_at ? `listed ${row.listed_at}` : 'listing date unknown'));
      tr.append(name);
      tr.append(el('td', 'cat', row.category ?? 'uncategorised'));

      const chains = el('td', 'num');
      chains.append(el('span', 'chip', row.chains.length === 1 ? row.chains[0] : `${row.chains.length} chains`));
      tr.append(chains);

      tr.append(el('td', 'num', usd(row.tvl_usd)));
      tr.append(el('td', `num ${row.change_7d === null ? 'flat' : row.change_7d >= 0 ? 'up' : 'down'}`, pct(row.change_7d)));
      tr.append(el('td', 'num implied', usd(implied)));

      const flags = el('td', 'flags');
      const shown = row.flags.slice(0, 2);
      shown.forEach((flag) => flags.append(el('span', 'flag', flag)));
      if (row.flags.length > shown.length) flags.append(el('span', 'flag more', `+${row.flags.length - shown.length}`));
      if (!row.flags.length) flags.append(el('span', 'flag ok', 'nothing flagged'));
      tr.append(flags);
      body.append(tr);
    });
    $('empty').hidden = top.length > 0;
    $('count').textContent = `${rows.length} of ${D.rows.length} pre-token protocols match`;
  }

  function bar(label, value, note) {
    const wrap = el('div', 'comp');
    wrap.append(el('span', 'comp-label', label));
    const track = el('div', 'comp-track');
    const fill = el('i');
    fill.style.width = `${Math.max(3, Math.min(100, value * 55))}%`;
    track.append(fill);
    wrap.append(track);
    wrap.append(el('b', null, note));
    return wrap;
  }

  function paintDetail() {
    const row = D.rows.find((r) => r.slug === state.picked) ?? ranked()[0]?.row;
    if (!row) return;
    const detail = $('detail');
    detail.textContent = '';
    detail.hidden = false;
    const head = el('div', 'detail-head');
    head.append(el('p', 'kicker', `model rank ${D.rows.indexOf(row) + 1} of ${D.rows.length}`));
    head.append(el('h2', null, row.name));
    head.append(el('p', 'detail-meta', `${row.category ?? 'uncategorised'} · ${row.chains.join(', ')}`));
    detail.append(head);

    const scored = score(row, state.sandbox);
    const implied = el('p', 'detail-implied', usd(scored.implied));
    implied.append(el('small', null, ' implied value at the current sandbox'));
    detail.append(implied);

    const comps = el('div', 'comps');
    comps.append(el('h3', null, 'How the score is built'));
    comps.append(bar('base', 0.9, `${usd(row.tvl_usd)} × ${state.sandbox.base}`));
    comps.append(bar('growth', scored.growthMult / 2, `×${scored.growthMult.toFixed(3)} on ${pct(scored.growth)}`));
    comps.append(bar('maturity', row.maturity_multiplier / 2, `×${row.maturity_multiplier} at ${row.age_days ?? '?'} days`));
    comps.append(bar('breadth', row.breadth_multiplier / 2, `×${row.breadth_multiplier} on ${row.chains.length} chains`));
    comps.append(bar('category', row.category_multiplier / 2, `×${row.category_multiplier} for ${row.category ?? 'none'}`));
    detail.append(comps);

    detail.append(el('h3', null, 'Before you commit'));
    const flags = el('ul', 'flag-list');
    if (row.flags.length) row.flags.forEach((f) => flags.append(el('li', null, f)));
    else flags.append(el('li', null, 'Nothing in the snapshot stands out as a caveat.'));
    detail.append(flags);

    detail.append(el('h3', null, 'Farm plan'));
    const plan = el('ol', 'plan');
    plan.append(el('li', null, 'Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.'));
    plan.append(el('li', null, `Supply $${row.tvl_usd >= 1e9 ? 150 : 75} into ${row.name} on ${row.chains[0] ?? 'its main chain'} and keep the position open.`));
    plan.append(el('li', null, 'Make one qualifying action a week: a deposit, a borrow, a swap or a vote.'));
    plan.append(el('li', null, `Hold for at least ${row.age_days !== null && row.age_days < 180 ? 60 : 30} days so the activity spans more than one snapshot.`));
    plan.append(el('li', null, `Watch ${row.name}'s own announcement page and governance forum weekly for a token or points date.`));
    plan.append(el('li', null, 'Claim only from the link the protocol itself publishes, and never pay a fee to claim.'));
    plan.append(el('li', null, 'Log the wallet, the dates and every transaction so the position can be repeated or unwound.'));
    detail.append(plan);

    detail.append(el('p', 'detail-foot', `${row.slug} · TVL ${usd(row.tvl_usd)} · 7d ${pct(row.change_7d)} · market cap ${usd(row.mcap_usd)}`));
  }

  const BOARD_HEAD = '<tr><th class="num">#</th><th>Protocol</th><th>Category</th><th class="num">Chains</th><th class="num">TVL</th><th class="num">7d</th><th class="num">Implied</th><th>Watch-outs</th></tr>';
  const LIVE_HEAD = '<tr><th class="num">#</th><th>Protocol</th><th>Category</th><th class="num">Chains</th><th class="num">TVL</th><th class="num">Market cap</th><th class="num">7d</th><th>Status</th></tr>';

  function paintLive() {
    $('board').querySelector('thead').innerHTML = LIVE_HEAD;
    const body = $('rows');
    body.textContent = '';
    D.live.forEach((row, i) => {
      const tr = el('tr');
      tr.append(el('td', 'num rank', String(i + 1)));
      tr.append(el('td', 'name', row.name));
      tr.append(el('td', 'cat', row.category ?? 'uncategorised'));
      tr.append(el('td', 'num', String(row.chains.length)));
      tr.append(el('td', 'num', usd(row.tvl_usd)));
      tr.append(el('td', 'num', usd(row.mcap_usd)));
      tr.append(el('td', `num ${row.change_7d >= 0 ? 'up' : 'down'}`, pct(row.change_7d)));
      tr.append(el('td', 'flags', 'trades already · market value, never ranked'));
      body.append(tr);
    });
    $('count').textContent = `${D.live.length} protocols that already have a token, by market cap`;
    $('empty').hidden = true;
  }

  function slider(label, key, max) {
    const row = el('label', 'slider');
    row.append(el('span', null, label));
    const input = document.createElement('input');
    input.type = 'range';
    input.min = '0';
    input.max = String(max);
    input.value = String(Math.round(state.sandbox[key] * 1000));
    const out = el('b', null, state.sandbox[key].toFixed(3));
    input.addEventListener('input', () => {
      state.sandbox[key] = Number(input.value) / 1000;
      out.textContent = state.sandbox[key].toFixed(3);
      if (state.view === 'board') { paintBoard(); paintDetail(); }
    });
    row.append(input, out);
    return row;
  }

  function paintMethod() {
    const m = $('method');
    m.hidden = false;
    m.textContent = '';
    m.append(el('h2', null, 'The model, stated in full'));
    m.append(el('p', 'lede', "A protocol's implied value is its TVL times a base multiple, scaled by its 7-day change, its maturity, how many chains it counts and the durability of its category. Nothing else enters, and no protocol is named in the code."));

    const formula = el('pre', 'formula');
    formula.textContent = `implied = max(1, round(
  tvl_usd × base_multiple
  × (1 + clamp(change_7d, ${D.model.growth_floor}, ${D.model.growth_cap}) / 100 × growth_weight)
  × (${D.model.maturity_floor} + min(age_days, ${D.model.maturity_days}) / ${D.model.maturity_days} × ${D.model.maturity_range})
  × breadth: 1 + 0.04 for each chain past the first, capped at five
  × category: Lending 1.06, CDP 1.05, Liquid Staking 1.02, Dexs 1.00, Perps 0.97, RWA 0.98, Bridge 0.90, Canonical Bridge 0.86, and 0.96 for anything unnamed
))`;
    m.append(formula);

    const sandbox = el('div', 'sandbox');
    sandbox.append(el('h3', null, 'Change the two constants and watch the board reorder'));
    sandbox.append(slider('Base multiple', 'base', 500));
    sandbox.append(slider('Growth weight', 'growth', 200));
    const reset = el('button', 'reset', 'Reset to the shipped model');
    reset.type = 'button';
    reset.addEventListener('click', () => {
      state.sandbox = { base: D.model.base_multiple, growth: D.model.growth_weight };
      state.view = 'board';
      paintAll();
    });
    sandbox.append(reset);
    m.append(sandbox);

    m.append(el('h3', null, 'What the board covers'));
    const covers = el('ul', 'covers');
    covers.append(el('li', null, `${D.watchlist_size} watchlist protocols: at or above $${(D.floor_usd / 1e6).toFixed(0)}M of TVL, no token, no version marker, no wrapped or staked product.`));
    covers.append(el('li', null, `${D.early_size} more pre-token protocols below the floor, taken by TVL, so the early radar is not empty.`));
    covers.append(el('li', null, `${D.live_size} protocols that already trade, shown apart at market value and never mixed into the ranking.`));
    covers.append(el('li', null, "The snapshot carries no score, no yield and no signal: every number above is this entry's own arithmetic."));
    m.append(covers);

    m.append(el('h3', null, 'Reading a row'));
    const reads = el('ul', 'covers');
    reads.append(el('li', null, 'Implied is what the model says the float behind the protocol could be worth, not a price and not a promise.'));
    reads.append(el('li', null, 'Watch-outs are the snapshot fields that argue for caution: no 7-day change, a single chain, a listing under 90 days old.'));
    reads.append(el('li', null, 'The farm plan is the same seven steps for every protocol, with the capital and the holding window drawn from its TVL and age.'));
    m.append(reads);
  }

  function paintAll() {
    document.querySelector('.layout').hidden = state.view !== 'board';
    $('controls').hidden = state.view !== 'board';
    $('method').hidden = state.view !== 'method';
    $('detail').hidden = state.view !== 'board';
    if (state.view === 'board') $('board').querySelector('thead').innerHTML = BOARD_HEAD;
    document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('is-on', t.dataset.view === state.view));
    if (state.view === 'board') { paintBoard(); paintDetail(); }
    else if (state.view === 'live') paintLive();
    else paintMethod();
  }

  function boot() {
    paintStamp();
    paintFilters();
    $('q').addEventListener('input', (e) => { state.q = e.target.value; paintBoard(); });
    $('cat').addEventListener('change', (e) => { state.category = e.target.value; paintBoard(); });
    $('chain').addEventListener('change', (e) => { state.chain = e.target.value; paintBoard(); });
    $('floor').addEventListener('change', (e) => { state.floor = e.target.value; paintBoard(); });
    $('sort').addEventListener('change', (e) => { state.sort = e.target.value; paintBoard(); });
    document.querySelectorAll('.tab').forEach((tab) => tab.addEventListener('click', () => { state.view = tab.dataset.view; paintAll(); }));
    document.getElementById('app').setAttribute('aria-busy', 'false');
    paintAll();
  }

  // handles the screenshot run uses: filter the board and pick a row without a mouse
  window.radar = {
    state,
    paintAll,
    filter: ({ q = '', category = 'all', chain = 'all', floor = 0, sort = 'rank' } = {}) => {
      Object.assign(state, { q, category, chain, floor, sort });
      $('q').value = q; $('cat').value = category; $('chain').value = chain; $('floor').value = String(floor); $('sort').value = sort;
      paintBoard();
    },
    pick: (slug) => { state.picked = slug; paintAll(); },
    view: (view) => { state.view = view; paintAll(); },
  };
  boot();
})();
