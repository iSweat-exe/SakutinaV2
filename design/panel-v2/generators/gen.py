import json
CLK = '<span class="saved"><svg class="ic" aria-hidden="true"><use href="#i-clock"></use></svg>Synced 19:10 UTC</span>'
def head(t, sub, tools=CLK):
    return f'<header class="head rise"><div><h1>{t}</h1><p class="sub">{sub}</p></div><div class="tools">{tools}</div></header>'
def kpis(items, cls, d=50):
    h = f'<section class="kpis {cls} rise" style="--d:{d}ms" aria-label="Key figures">'
    for l, v, f, *x in items:
        vc = x[0] if x else ''; fc = x[1] if len(x) > 1 else ''
        h += f'<div class="kpi"><span class="l">{l}</span><span class="v {vc}">{v}</span><span class="f {fc}">{f}</span></div>'
    return h + '</section>'
def sect(d, title, sub, body, right='', label=None):
    return f'<section class="sect rise" style="--d:{d}ms" aria-label="{label or title}"><div class="sh"><div><h2 class="t">{title}</h2><p>{sub}</p></div>{right}</div>{body}</section>'
def barchart(cols, lbls, ticks, n, gap=6, ch=220):
    return f'''<div><div class="cx" style="--ch:{ch}px"><sc-for list="{{{{ {ticks} }}}}" as="t" hint-placeholder-count="5"><div class="cxg {{{{ t.cls }}}}" style="bottom:{{{{ t.pos }}}}"><span>{{{{ t.label }}}}</span></div></sc-for>
<div class="cxb n{n}" style="--n:{n};--gap:{gap}px"><sc-for list="{{{{ {cols} }}}}" as="c" hint-placeholder-count="{n}"><div class="cxc {{{{ c.cls }}}}" style="--h:{{{{ c.h }}}};--dl:{{{{ c.dl }}}}"><span class="cxt">{{{{ c.tip }}}}</span><span class="cxr"></span></div></sc-for></div></div>
<div class="cxl n{n}" style="--n:{n};--gap:{gap}px"><sc-for list="{{{{ {lbls} }}}}" as="l" hint-placeholder-count="{n}"><span class="{{{{ l.cls }}}}">{{{{ l.t }}}}</span></sc-for></div></div>'''
def areachart(cols, lbls, ticks, curve, n, ch=200, extra=''):
    return f'''<div><div class="cx" style="--ch:{ch}px"><sc-for list="{{{{ {ticks} }}}}" as="t" hint-placeholder-count="5"><div class="cxg {{{{ t.cls }}}}" style="bottom:{{{{ t.pos }}}}"><span>{{{{ t.label }}}}</span></div></sc-for>
<svg class="cxs" viewBox="{{{{ {curve}.vb }}}}" preserveAspectRatio="none" aria-hidden="true"><path class="ar" d="{{{{ {curve}.area }}}}"></path><path class="ln" d="{{{{ {curve}.line }}}}"></path>{extra}</svg>
<div class="cxb" style="--n:{n};--gap:0px"><sc-for list="{{{{ {cols} }}}}" as="c" hint-placeholder-count="{n}"><div class="cxc" style="--h:{{{{ c.h }}}}"><span class="cxt">{{{{ c.tip }}}}</span><span class="cxd"></span></div></sc-for></div></div>
<div class="cxl n{n}" style="--n:{n};--gap:0px"><sc-for list="{{{{ {lbls} }}}}" as="l" hint-placeholder-count="{n}"><span class="{{{{ l.cls }}}}">{{{{ l.t }}}}</span></sc-for></div></div>'''
def dd(label, tog, openv, text, opts, sm=False, up=''):
    return f'''<div class="f2 sel2"><sc-if value="{{{{ {label} }}}}" hint-placeholder-val="{{{{ false }}}}"><span class="fl2">{{{{ {label} }}}}</span></sc-if><button type="button" class="dd {'sm' if sm else ''}" aria-haspopup="listbox" aria-expanded="{{{{ {openv} }}}}" onClick="{{{{ {tog} }}}}"><span class="v">{{{{ {text} }}}}</span><svg class="ic" aria-hidden="true"><use href="#i-down"></use></svg></button><sc-if value="{{{{ {openv} }}}}" hint-placeholder-val="{{{{ false }}}}"><div class="ddm" role="listbox"><sc-for list="{{{{ {opts} }}}}" as="o" hint-placeholder-count="3"><button type="button" class="opt {{{{ o.cls }}}}" role="option" aria-selected="{{{{ o.sel }}}}" onClick="{{{{ o.pick }}}}"><span class="grow"><b>{{{{ o.label }}}}</b></span><sc-if value="{{{{ o.sel }}}}" hint-placeholder-val="{{{{ false }}}}"><svg class="ic tick" aria-hidden="true"><use href="#i-check"></use></svg></sc-if></button></sc-for></div></sc-if></div>'''
def wrap(body): return '<div class="in">\n' + body + '\n</div>'
P = {}
# ---------------- ERRORS
def erow(var):
    return f'''<sc-for list="{{{{ {var} }}}}" as="r" hint-placeholder-count="1"><button class="er {{{{ r.cls }}}}" aria-expanded="{{{{ r.open }}}}" onClick="{{{{ r.tog }}}}"><span class="rk">{{{{ r.rank }}}}</span><span class="m"><span class="src">{{{{ r.src }}}}</span><span class="msg">{{{{ r.msg }}}}</span></span><span class="rt"><span>{{{{ r.rt1 }}}}</span><br><span>{{{{ r.rt2 }}}}</span></span><span class="ex"><span><b>Source</b> {{{{ r.src }}}} · {{{{ r.kind }}}}</span><span><b>Server</b> {{{{ r.server }}}}</span><span><b>Seen</b> {{{{ r.when }}}}</span><span><b>Message</b> {{{{ r.full }}}}</span></span></button></sc-for>'''
P['DevErrors'] = dict(title='Developers · Errors', group='health', body=wrap('\n'.join([
 head('Errors', 'Everything the bot threw, with repeats counted once'),
 kpis([('Last 24 hours', '0', 'No errors today', 'ok'), ('Last 7 days', '1', 'One distinct error')], 'k2'),
 sect(90, 'Per day', 'Last 14 days, UTC', barchart('ecols', 'elbls', 'eticks', 14)),
 sect(130, 'Most frequent', 'Same source, name and message, over 7 days. Select a row to read it whole.', '<div class="tb">' + erow('efreq') + '</div>'),
 sect(170, 'Latest', 'The 20 most recent, with the server they happened on', '<div class="tb">' + erow('elast') + '</div>')])),
 vals='''
    const days14 = dayList(11, 20, 14); const ev = [0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0];
    const FULL = 'Failed query: select count(*)::int from "bug_report" where ("bug_report"."user_id" = $1 and "bug_report"."created_at" >= $2) params: <id>,Wed Dec 16 2026 16:44:21 GMT+0000 (Coordinated Universal Time)';
    const erows = (pre, mk) => [0].map(() => { const id = pre + '1'; const o = X.ex === id; return Object.assign({ cls: (o ? 'open ' : '') + (pre === 'l' ? 'lt' : ''), open: o, tog: () => dvSet({ ex: o ? '' : id }), src: 'bg', msg: FULL, full: FULL, kind: 'Button or menu', server: '1317931106993180763', when: '2026-12-16 17:44 UTC' }, mk); });
    const PGX = {
      ecols: mkCols(ev, days14, 4, (v, i, l) => l + ' · ' + v + (v === 1 ? ' error' : ' errors'), (v) => v > 0 ? 'w' : ''), elbls: mkLbls(days14, 1, 0), eticks: mkTicks(4, (v) => String(Math.round(v))),
      efreq: erows('f', { rank: '1', rt1: 'Button or menu', rt2: '2026-12-16 17:44 UTC' }), elast: erows('l', { rank: '2026-12-16 17:44 UTC', rt1: 'Server 1317931106993180763', rt2: '' })
    };
''')
# ---------------- JOBS
P['DevJobs'] = dict(title='Developers · Background jobs', group='health', body=wrap('\n'.join([
 head('Background jobs', 'Scheduled work the bot runs by itself'),
 sect(60, 'Jobs', 'Last pass written by the bot, once a minute', '''<div class="tb" style="--cols:minmax(0,1.6fr) 170px 210px 110px"><div class="tr th"><span>Job</span><span>Last run</span><span>Performance</span><span>Status</span></div>
<sc-for list="{{ jobs }}" as="j" hint-placeholder-count="16"><div class="tr lk" style="animation-delay:{{ j.dl }}"><div class="tc"><b>{{ j.name }}</b></div><div class="tc"><span class="n">{{ j.last }}</span><small>{{ j.every }}</small></div><div class="tc"><span class="n">{{ j.ms }}</span><small>{{ j.runs }}</small></div><span class="st {{ j.cls }}"><i></i>{{ j.status }}</span></div></sc-for></div>''')])),
 vals='''
    const JB = [['Activity Flush', 'just now', 'every 60 s', 168, 11530], ['Alerts', '26 min ago', 'every 30 minutes', 555, 376], ['Anniversaries', '26 min ago', 'every hour', 26, 201], ['Automations', '1 min ago', 'every 10 s', 44, 8682], ['Backup Snapshot', '3 h ago', 'every 24 hours', 1420, 9], ['Bank Interest', '26 min ago', 'every 30 minutes', 165, 393], ['Changelog', 'just now', 'every 5 minutes', 51, 2316], ['Engagement', 'just now', 'every 30 s', 66, 890], ['Fishing Sweep', 'just now', 'every 30 s', 22, 9690], ['Market Quote', '6 min ago', 'every 10 minutes', 196, 1161], ['Panel Requests', 'just now', 'every 5 s', 66, 138299], ['Quest Reset', '3 h ago', 'every 24 hours', 93, 9], ['Random Events', 'just now', 'every 30 s', 124, 22950], ['Retention Purge', '1 h ago', 'every 6 hours', 874, 44], ['Shard Heartbeat', 'just now', 'every 60 s', 31, 11531], ['Team Sync', '41 min ago', 'every hour', 212, 201]];
    const PGX = { jobs: JB.map(([name, last, every, ms, runs], i) => ({ name, last, every, ms: nf(ms) + ' ms', runs: nf(runs) + ' runs · 0 failed', status: 'Healthy', cls: '', dl: (i * 18) + 'ms' })) };
''')
# ---------------- AVAILABILITY
P['DevUptime'] = dict(title='Developers · Availability', group='health', body=wrap('\n'.join([
 head('Availability', 'Is the bot answering, and for how long'),
 kpis([('Now', 'Alive', 'Last heartbeat 2026-12-20 02:35 UTC', 'ok'), ('Last 30 days', '99.8%', 'Measured since 2026-12-12 02:04 UTC')], 'k2'),
 sect(90, 'Availability per day', 'Heartbeats received out of those expected (one a minute). A free Render service falls asleep after 15 minutes without a request.', barchart('ucols', 'ulbls', 'uticks', 30, 4)),
 sect(130, 'Interruptions', 'Gaps of more than 3 minutes between two heartbeats, last 30 days', '''<div class="tb"><sc-for list="{{ gaps }}" as="g" hint-placeholder-count="2"><div class="tr lg" style="--cols:minmax(0,1fr) auto"><div class="tc"><span class="mn">{{ g.t }}</span></div><div class="tc r"><b>{{ g.d }}</b></div></div></sc-for></div>''')])),
 vals='''
    const d30 = dayList(11, 20, 30); const DOWN = { 'Dec 15': 7, 'Dec 19': 9 };
    const uv = d30.map((l, i) => i < 21 ? null : (DOWN[l] ? Math.round((1 - DOWN[l] / 1440) * 1000) / 10 : 100));
    const PGX = {
      ucols: mkCols(uv, d30, 100, (v, i, l) => l + ' · ' + v + '%' + (DOWN[l] ? ' · ' + DOWN[l] + ' min down' : ''), (v) => v == null ? 'nd' : v < 100 ? 'w' : ''), ulbls: mkLbls(d30, 2, 1), uticks: mkTicks(100, (v) => Math.round(v) + '%'),
      gaps: [{ t: '2026-12-19 12:01 UTC → 2026-12-19 12:10 UTC', d: '9 minutes' }, { t: '2026-12-15 00:06 UTC → 2026-12-15 00:13 UTC', d: '7 minutes' }]
    };
''')
# ---------------- SHARDS
P['DevShards'] = dict(title='Developers · Shards', group='health', body=wrap('\n'.join([
 head('Shards', 'How the bot is split across Discord connections'),
 kpis([('Shards', '1', 'One process'), ('Servers', '2', '2 per shard'), ('Fullest shard', '2', 'Shard 0, limit 2,500'), ('Slowest ping', '101 ms', 'Shard 0')], 'k4'),
 sect(100, 'Shards', 'Written once a minute. The bot follows Discord\u2019s recommendation (about one shard per 1,000 servers) at each start.', '''<div class="tb" style="--cols:minmax(0,1fr) 190px 200px 170px"><div class="tr th"><span>Shard</span><span>Load</span><span>Latency</span><span>Status</span></div>
<sc-for list="{{ shards }}" as="h" hint-placeholder-count="1"><div class="tr lk"><div class="tc"><b>{{ h.name }}</b></div><div class="tc"><span class="n">{{ h.servers }}</span><small>{{ h.members }}</small></div><div class="tc"><span class="n">{{ h.ping }}</span><small>{{ h.disc }}</small></div><div class="tc"><span class="st {{ h.cls }}"><i></i>{{ h.status }}</span><small>{{ h.since }}</small></div></div></sc-for></div>''')])),
 vals='''
    const PGX = { shards: [{ name: 'Shard 0', servers: '2 servers', members: '74 members', ping: '101 ms', disc: '0 disconnections', status: 'Ready', since: 'Ready 19 min ago', cls: '' }] };
''')
# ---------------- COMMANDS
P['DevCommands'] = dict(title='Developers · Commands', group='usage', body=wrap('\n'.join([
 head('Commands', 'What members run, how fast it answers, and what nobody uses'),
 kpis([('Runs, 30 days', '258', 'Across both servers'), ('Failed', '0', '0% of runs', 'ok'), ('Never used', '{{ neverN }}', 'In 30 days')], 'k3'),
 sect(90, 'Per day', 'Runs that succeeded and that failed', barchart('ccols', 'clbls', 'cticks', 30, 4), '<span class="legend2"><span><i></i>Succeeded</span><span><i class="b"></i>Failed</span></span>'),
 '''<div class="cols2 rise" style="--d:130ms"><section class="col colA cmdrank" aria-label="Most used"><div class="sh"><div><h2 class="t">Most used</h2><p>Top 15, last 30 days</p></div></div>
<div class="tb" style="--cols:minmax(0,1fr) 80px 44px"><sc-for list="{{ top }}" as="m" hint-placeholder-count="15"><div class="tr lg lk" style="--cols:minmax(0,1fr) 84px 44px;padding:11px 0"><div class="tc"><b>{{ m.name }}</b><span class="mini" style="--w:{{ m.w }}"><i></i></span></div><div class="tc r"><span class="mn" style="color:var(--ink-3)">{{ m.ms }}</span></div><div class="tc r"><span class="n"><b style="display:inline">{{ m.n }}</b></span></div></div></sc-for></div></section>
<section class="col colB" aria-label="Failing"><div class="sh"><div><h2 class="t">Failing</h2><p>Commands that threw, highest rate first</p></div></div><div class="big"><span class="tile ac"><svg class="ic" aria-hidden="true"><use href="#i-term"></use></svg></span><b>No failing command</b><p>Every run in the last 30 days succeeded.</p></div></section></div>''',
 sect(170, 'Never used', 'Registered commands without a single run in 30 days: dead, or nobody finds them', '''<div class="tb"><sc-if value="{{ famEmpty }}" hint-placeholder-val="{{ false }}"><div class="big"><span class="tile"><svg class="ic" aria-hidden="true"><use href="#i-search"></use></svg></span><b>No command matches</b><p>Try another word.</p></div></sc-if><sc-for list="{{ fams }}" as="f" hint-placeholder-count="12"><div class="fam"><b>{{ f.name }}<small>{{ f.n }}</small></b><div class="chs"><sc-for list="{{ f.cmds }}" as="c" hint-placeholder-count="4"><span class="cm">{{ c }}</span></sc-for></div></div></sc-for></div>''',
 '<label class="fq"><svg class="ic" aria-hidden="true"><use href="#i-search"></use></svg><input type="text" placeholder="Filter commands" aria-label="Filter commands" value="{{ cq }}" onInput="{{ onCq }}"></label>')])),
 vals='''
    const d30c = dayList(11, 20, 30); const cv = d30c.map((l, i) => i < 21 ? 0 : [8, 44, 50, 26, 37, 8, 25, 53, 7][i - 21]);
    const TOP = [['economy work', 621, 84], ['economy daily', 664, 46], ['economy deposit', 548, 30], ['interact kiss', 1184, 17], ['interact hug', 1058, 11], ['market buy', 803, 11], ['economy withdraw', 598, 10], ['interact pat', 1353, 5], ['interact sleep', 899, 4], ['job play', 908, 4], ['economy pay', 740, 3], ['interact nya', 1149, 3], ['job sell', 745, 3], ['me job', 515, 3], ['server leaderboard', 625, 3]];
    const NEV = 'birthday config,birthday remove,birthday set,birthday view,bot changelog,bot help,casino coinflip,casino dice,casino plinko,casino poker,casino roulette,casino slots,casino wheel,config start,counting off,counting set,economy history,giveaway cancel,giveaway end,giveaway reroll,giveaway start,info avatar,info ping,info user,interact bleh,interact blowkiss,interact bored,interact confused,interact cuddle,interact handshake,interact highfive,interact lappillow,interact laugh,interact shake,interact think,interact thumbsup,interact waifu,interact yawn,invites show,invites top,job choose,job inventory,job list,job market,market nasdaq,market nasdaq-buy,market nasdaq-sell,marry divorce,marry propose,me achievements,me card,me forget,me stats,me xp,mod ban,mod kick,mod purge,mod timeout,mod unban,mod untimeout,mod unwarn,mod warn,mod warnings,nsfw neko,nsfw waifu,phaethon activity,phaethon compare,phaethon profile,phaethon search,player gift,player use,poll create,server alerts,server channels,server health,server inactive,server info,server lockdown,server stats,server treasury,server unlock,shop buy,shop sell,shop-admin add,shop-admin edit,shop-admin give,shop-admin remove,shop-admin stock,shop-admin take,social block,social blocked,social privacy,social stats,social top,social unblock,starboard off,starboard set,sticky remove,sticky set,suggestion send,ticket add,ticket close,ticket panel,ticket remove'.split(',');
    const cq = (X.cq || '').trim().toLowerCase(); const shown = NEV.filter((c) => !cq || c.includes(cq)); const fm = {};
    shown.forEach((c) => { const f = c.split(' ')[0]; (fm[f] = fm[f] || []).push(c.slice(f.length + 1)); });
    const PGX = {
      neverN: String(NEV.length), cq: X.cq || '', onCq: (e) => dvSet({ cq: e.target.value }),
      ccols: mkCols(cv, d30c, 60, (v, i, l) => l + ' · ' + v + (v === 1 ? ' run' : ' runs'), () => ''), clbls: mkLbls(d30c, 2, 1), cticks: mkTicks(60, (v) => String(Math.round(v))),
      top: TOP.map(([name, ms, n]) => ({ name, ms: nf(ms) + ' ms', n, w: Math.round(n / 84 * 100) + '%' })),
      fams: Object.keys(fm).map((f) => ({ name: f, n: String(fm[f].length), cmds: fm[f] })), famEmpty: shown.length === 0
    };
''')
# ---------------- SERVERS
P['DevServers'] = dict(title='Developers · Servers', group='usage', body=wrap('\n'.join([
 head('Servers', 'Where the bot lives, by size and by activity'),
 kpis([('Small', '2', 'Under 100 members · 74 in total'), ('Medium', '0', '100 to 999 · 0 in total'), ('Large', '0', '1,000 or more · 0 in total')], 'k3'),
 '''<div class="cols2 rise" style="--d:90ms"><section class="col colA" aria-label="Largest"><div class="sh"><div><h2 class="t">Largest</h2><p>By member count</p></div></div>
<div class="tb" style="--cols:minmax(0,1fr) 110px 190px"><sc-for list="{{ large }}" as="v" hint-placeholder-count="2"><div class="tr lk"><div class="tc" style="display:flex;align-items:center;gap:12px"><span class="av">{{ v.init }}</span><b>{{ v.name }}</b></div><div class="tc"><span class="n">{{ v.members }}</span></div><div class="tc"><small>{{ v.active }}</small></div></div></sc-for></div></section>
<section class="col colB" aria-label="Inactive"><div class="sh"><div><h2 class="t">Inactive</h2><p>{{ inactSub }}</p></div></div>
<div class="tb"><sc-for list="{{ inactive }}" as="v" hint-placeholder-count="1"><div class="tr lg lk" style="--cols:minmax(0,1fr) auto"><div class="tc" style="display:flex;align-items:center;gap:12px"><span class="av">{{ v.init }}</span><span><b>{{ v.name }}</b><small>{{ v.members }}</small></span></div><div class="tc r"><small>{{ v.active }}</small></div></div></sc-for></div></section></div>'''])),
 vals='''
    const SV = [{ init: 'UW', name: 'Uwu Server', members: '69 members', active: 'Active Sun, Dec 20' }, { init: 'SA', name: 'Sakutina DEV', members: '5 members', active: 'No activity recorded' }];
    const PGX = { large: SV, inactive: SV.slice(1), inactSub: '1 with no activity for 14 days or more, longest first' };
''')
# ---------------- GROWTH
P['DevGrowth'] = dict(title='Developers · Growth', group='usage', body=wrap('\n'.join([
 head('Growth', 'How many servers and people the bot reaches over time'),
 kpis([('Servers', '2', '0 since 2026-12-12'), ('Unique users', '68', '\u22121 since 2026-12-12', '', 'warn'), ('Members', '74', 'Counted per server')], 'k3'),
 sect(90, 'Servers', 'One snapshot a day, because the database keeps no history of it', areachart('gcols1', 'glbls', 'gticks1', 'gcur1', 9)),
 sect(130, 'Unique users', 'Distinct people across all servers', areachart('gcols2', 'glbls', 'gticks2', 'gcur2', 9))])),
 vals='''
    const gd = dayList(11, 20, 9); const gs = [2, 2, 2, 2, 2, 2, 2, 2, 2], gu = [69, 69, 69, 69, 69, 69, 69, 68, 68];
    const PGX = {
      glbls: mkLbls(gd, 1, 0), gcols1: mkCols(gs, gd, 4, (v, i, l) => l + ' · ' + v + ' servers'), gticks1: mkTicks(4, (v) => String(Math.round(v))), gcur1: mkCurve(gs, 4),
      gcols2: mkCols(gu, gd, 80, (v, i, l) => l + ' · ' + v + ' users'), gticks2: mkTicks(80, (v) => String(Math.round(v))), gcur2: mkCurve(gu, 80)
    };
''')
# ---------------- BUGS
P['DevBugs'] = dict(title='Developers · Bug reports', group='product', body=wrap('\n'.join([
 head('Bug reports', 'What members reported from the bot'),
 kpis([('Open', '0', 'Waiting for a fix', 'ok'), ('Resolved', '1', 'Deleted after 90 days')], 'k2'),
 sect(90, 'Reports', '{{ repSub }}', '''<div class="tb"><sc-if value="{{ repEmpty }}" hint-placeholder-val="{{ false }}"><div class="big"><span class="tile ac"><svg class="ic" aria-hidden="true"><use href="#i-bug"></use></svg></span><b>No report matches these filters</b><p>{{ repHint }}</p></div></sc-if>
<sc-for list="{{ reps }}" as="r" hint-placeholder-count="1"><div class="rep"><span class="tile ok2"><svg class="ic" aria-hidden="true"><use href="#i-check"></use></svg></span><div><b>{{ r.title }}</b><small>{{ r.who }} · {{ r.server }}</small></div><span class="st"><i></i>Resolved · {{ r.when }}</span></div></sc-for></div>''',
 '<div class="fl3"><div class="seg seg3" style="--x:{{ bugX }}" role="group" aria-label="Status"><sc-for list="{{ bugSeg }}" as="o" hint-placeholder-count="3"><button type="button" aria-pressed="{{ o.on }}" onClick="{{ o.pick }}">{{ o.label }}</button></sc-for></div>' + dd('noLbl', 'srvTog', 'srvOpen', 'srvText', 'srvOpts', True) + '</div>')])),
 vals='''
    const noLbl = '';
    const RP = [{ id: 'b1', title: 'Casino slots show a payout of 0 coins', who: 'Rafaux', server: 'Uwu Server', when: 'Dec 14', st: 'resolved' }];
    const bf = X.bugF || 'open', bs = X.bugS || '';
    const rl = RP.filter((r) => (bf === 'all' || r.st === bf) && (!bs || r.server === bs));
    const SRVS = ['All servers', 'Uwu Server', 'Sakutina DEV'];
    const PGX = {
      noLbl: '', repSub: rl.length + ' shown \u00b7 newest first, the 200 latest at most', repEmpty: rl.length === 0, reps: rl, repHint: bf === 'open' ? 'Nothing is waiting for a fix. Switch to Resolved or All to see past reports.' : 'Try another status or server.',
      bugX: ['open', 'resolved', 'all'].indexOf(bf), bugSeg: [['open', 'Open'], ['resolved', 'Resolved'], ['all', 'All']].map(([k, label]) => ({ label, on: bf === k, pick: () => dvSet({ bugF: k }) })),
      srvOpen: X.dd === 'bugS', srvText: bs || 'All servers', srvTog: () => dvSet({ dd: X.dd === 'bugS' ? '' : 'bugS' }), srvOpts: SRVS.map((n) => ({ label: n, sel: (bs || 'All servers') === n, cls: (bs || 'All servers') === n ? 'on' : '', pick: () => dvSet({ bugS: n === 'All servers' ? '' : n, dd: '' }) }))
    };
''')
# ---------------- DATABASE
P['DevDatabase'] = dict(title='Developers · Database', group='data', body=wrap('\n'.join([
 head('Database', 'How much room is used, and what takes it'),
 kpis([('Used', '22.7 MB', '4.5% of 500 MB'), ('Growth', '0.46 MB / day', 'Trend over the last 60 days'), ('Full around', '2029-10-18', 'In 1,033 days')], 'k3'),
 '<section class="rise" style="--d:80ms" aria-label="Plan usage"><div class="meter" role="img" aria-label="22.7 MB used of 500 MB"><i style="--w:4.5%"></i></div><div class="mlab"><span>22.7 MB used</span><span>500 MB plan limit</span></div></section>',
 sect(110, 'Size per day', 'Whole database, one snapshot a day. The dashed line is the plan limit.', areachart('dcols', 'dlbls', 'dticks', 'dcur', 9, 200, '<line class="lim" x1="0" x2="900" y1="0.6" y2="0.6"></line>').replace('<div class="cx" style="--ch:200px">', '<div class="cx" style="--ch:200px"><span class="cxlim">Limit 500 MB</span>')),
 sect(150, 'Largest tables', 'Public schema, with indexes. Supabase counts every schema, so its own figure is a little higher.', '''<div class="tb" style="--cols:minmax(0,1fr) 120px 90px"><sc-for list="{{ tables }}" as="t" hint-placeholder-count="10"><div class="tr lg lk" style="--cols:minmax(0,1fr) 110px 90px;padding:12px 0"><div class="tc"><span class="mn" style="color:var(--ink)">{{ t.name }}</span><span class="mini" style="--w:{{ t.w }}"><i></i></span></div><div class="tc r"><small>{{ t.rows }}</small></div><div class="tc r"><span class="n">{{ t.size }}</span></div></div></sc-for></div>''')])),
 vals='''
    const dd9 = dayList(11, 20, 9); const sz = [22.0, 22.1, 22.2, 22.3, 22.4, 22.5, 22.6, 22.7, 22.7];
    const TB = [['economy_ledger', 2449, 1.26], ['bot_heartbeat', 11531, 0.81], ['casino_entry', 2429, 0.7], ['treasury_entry', 586, 0.24], ['social_edge_daily', 201, 0.16], ['bot_command_stat', 633, 0.15], ['bot_job_run', 1904, 0.12], ['member_event', 211, 0.08], ['user_profile', 70, 0.05], ['bug_report', 1, 0.01]];
    const PGX = {
      dlbls: mkLbls(dd9, 1, 0), dcols: mkCols(sz, dd9, 500, (v, i, l) => l + ' · ' + v.toFixed(1) + ' MB'), dticks: mkTicks(500, (v) => Math.round(v) + ' MB'), dcur: mkCurve(sz, 500),
      tables: TB.map(([name, rows, mb]) => ({ name, rows: nf(rows) + ' rows', size: mb + ' MB', w: Math.round(mb / 1.26 * 100) + '%' }))
    };
''')
# ---------------- PERMISSIONS
AREAS = [('Community', 'Profiling, Social, Community tools, Random events, Onboarding, Invites, Presence, Roles, Messages, Automation'), ('Economy', 'Balance, Casino, Market, Activity'), ('Moderation & security', 'Anti-Raid, Moderation, Phaethon, Auto-Mod, Tickets'), ('Progression', 'XP & levels, Achievements, Quests, Jobs, Member history'), ('Settings', 'Modules, Changelog'), ('Shop', 'Shop')]
P['DevPermissions'] = dict(title='Developers · Permissions', group='access', body=wrap('\n'.join([
 head('Permissions', 'Which part of the panel each administrator can reach', '<span class="saved {{ savCls }}" aria-live="polite"><svg class="ic" aria-hidden="true"><use href="#i-check"></use></svg>{{ savTxt }}</span>'),
 sect(70, 'Panel permissions', 'By default every administrator of a server has access to the whole panel. Restrict one to give only some areas.', '''<sc-if value="{{ noSrv }}" hint-placeholder-val="{{ false }}"><div class="big"><span class="tile"><svg class="ic" aria-hidden="true"><use href="#i-lock"></use></svg></span><b>Choose a server</b><p>Permissions are set per server and per administrator.</p></div></sc-if>
<sc-if value="{{ hasSrv }}" hint-placeholder-val="{{ true }}"><div class="tb">
<div class="who"><div class="id"><span class="av"><img src="{{ ownerImg }}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover"></span><div><b>{{ ownerName }}</b><small>{{ ownerId }}</small></div></div><div class="ctl2"><span>Server owner</span><span class="st"><i></i><b>Supreme administrator \u00b7 always full access</b></span></div></div>
<sc-for list="{{ admins }}" as="a" hint-placeholder-count="3"><div class="who"><div class="id"><span class="av"><img src="{{ a.img }}" alt="" style="width:100%;height:100%;border-radius:50%;object-fit:cover"></span><div><b>{{ a.name }}</b><small>{{ a.id }}</small></div></div>
<div class="ctl2"><span>Administrator</span><button type="button" class="switch" role="switch" aria-checked="{{ a.restricted }}" aria-label="Restrict {{ a.name }}" onClick="{{ a.toggle }}"><span class="k"></span></button><b>{{ a.modeLabel }}</b></div>
<sc-if value="{{ a.restricted }}" hint-placeholder-val="{{ false }}"><div class="areas"><sc-for list="{{ a.areas }}" as="r" hint-placeholder-count="6"><div class="ar2 {{ r.up }}"><h3>{{ r.name }}</h3><p>{{ r.pages }}</p><div class="f2 sel2"><button type="button" class="dd" aria-haspopup="listbox" aria-expanded="{{ r.open }}" onClick="{{ r.tog }}"><span class="v">{{ r.level }}</span><svg class="ic" aria-hidden="true"><use href="#i-down"></use></svg></button><sc-if value="{{ r.open }}" hint-placeholder-val="{{ false }}"><div class="ddm" role="listbox"><sc-for list="{{ r.opts }}" as="o" hint-placeholder-count="3"><button type="button" class="opt {{ o.cls }}" role="option" aria-selected="{{ o.sel }}" onClick="{{ o.pick }}"><span class="grow"><b>{{ o.label }}</b></span><sc-if value="{{ o.sel }}" hint-placeholder-val="{{ false }}"><svg class="ic tick" aria-hidden="true"><use href="#i-check"></use></svg></sc-if></button></sc-for></div></sc-if></div></div></sc-for></div></sc-if></div></sc-for></div></sc-if>''',
 dd('noLbl', 'psTog', 'psOpen', 'psText', 'psOpts', False))])),
 vals='''
    const noLbl = '';
    const AREAS = ''' + json.dumps(AREAS) + ''';
    const LV = ['No access', 'Read', 'Read and write'];
    const SRV = { 'Uwu Server': { owner: ['iSweat', '1138590489176707093'], admins: [['Adrian', '579641083307491348', false], ['allumeur2feu100combustible', '1011317540510769192', true], ['lakakakakak', '1378767822045315132', true]] }, 'Sakutina DEV': { owner: ['iSweat', '1138590489176707093'], admins: [['Rafaux', '1011317540510769193', false]] } };
    const IMG = ['/_blob/94f4a17678ade476ee424bc8ccfce54f', '/_blob/dcfe26a09a2a18b1e36081958a32550e'];
    const PS = X.ps || '';
    const sv = SRV[PS];
    const adm = sv ? sv.admins.map(([name, id, r0], ai) => {
      const key = PS + ':' + id; const restricted = X.res && key in X.res ? X.res[key] : r0; const lvl = (X.lv || {});
      return { name, id, img: IMG[ai % 2], restricted, modeLabel: restricted ? 'Restricted' : 'Full access', toggle: () => { this.dvSet({ res: Object.assign({}, X.res || {}, { [key]: !restricted }), dd: '' }); this.save(name + (restricted ? ' has full access' : ' is restricted'), 'perm'); },
        areas: AREAS.map(([an, pages], k) => { const ak = key + ':' + an; const cur = lvl[ak] || 0; const op = X.dd === ak;
          return { name: an, pages, level: LV[cur], open: op, up: op ? 'up' : '', tog: () => dvSet({ dd: op ? '' : ak }), opts: LV.map((l, li) => ({ label: l, sel: cur === li, cls: cur === li ? 'on' : '', pick: () => { this.dvSet({ lv: Object.assign({}, lvl, { [ak]: li }), dd: '' }); this.save(name + ': ' + an + ' set to ' + l.toLowerCase(), 'perm'); } })) }; }) };
    }) : [];
    const PGX = {
      noLbl: '', noSrv: !sv, hasSrv: !!sv, admins: adm, ownerName: 'iSweat', ownerId: '1138590489176707093', ownerImg: IMG[0],
      psOpen: X.dd === 'ps', psText: PS || 'Choose a server', psTog: () => dvSet({ dd: X.dd === 'ps' ? '' : 'ps' }), psOpts: Object.keys(SRV).map((n) => ({ label: n, sel: PS === n, cls: PS === n ? 'on' : '', pick: () => dvSet({ ps: n, dd: '' }) })),
      savCls: s.saving ? 'busy' : '', savTxt: s.saving ? 'Saving\\u2026' : 'All changes saved'
    };
''')
if __name__ == '__main__':
    import os
    for k, p in P.items():
        open('src/%s_tpl.html' % k, 'w').write(p['body'])
        open('src/%s_vals.js' % k, 'w').write(open('help.js').read() + p['vals'])
    json.dump({k: [p['title'], p['group']] for k, p in P.items()}, open('src/meta.json', 'w'))
    print(len(P), 'pages')
