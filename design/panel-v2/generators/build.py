import re, json, sys, os
exec(open('symbols.py').read())
ALL = {'Errors': 'DevErrors', 'Background jobs': 'DevJobs', 'Availability': 'DevUptime', 'Shards': 'DevShards', 'Commands': 'DevCommands', 'Servers': 'DevServers', 'Growth': 'DevGrowth', 'Bug reports': 'DevBugs', 'TODO': 'Todo', 'Embeds': 'Embeds', 'Database': 'DevDatabase', 'Permissions': 'DevPermissions'}
NAVCODE = '''    const NAV = %s, NAV2 = Object.assign({ Overview: 'Dev', 'Client panel': 'Main' }, NAV), CURP = '@@CUR@@';
    const navStay = (e) => { if (e && e.preventDefault) e.preventDefault(); this.setState({ paletteOpen: false, menuOpen: false, q: '' }); };
    const NV = { hrefDev: lk('Dev'), ovCur: CURP === 'Dev' ? 'on' : '', ovCa: CURP === 'Dev' ? 'page' : 'false', ovGo: CURP === 'Dev' ? navStay : undefined };
''' % json.dumps(ALL)
LK = "const lk = (n) => (this.props.mobile ? (n === 'Main' ? 'Mobile' : n + 'Mobile') : n) + '.dc.html';"
def nav(M, cur):
    M, n = re.subn(r"const lk = \(n\) => \(\{.*?\}\[n\]\) \+ '\.dc\.html';", LK, M, count=1, flags=re.S); assert n == 1
    old = "items: items.map(([l, icon], i) => ({ label: l, icon, i, cur: '', ca: 'false', href: '#', go: preview(l) })) };"
    assert old in M
    M = M.replace(old, "items: items.map(([l, icon], i) => ({ label: l, icon, i, cur: NAV[l] === CURP ? 'on' : '', ca: NAV[l] === CURP ? 'page' : 'false', href: NAV[l] ? lk(NAV[l]) : '#', go: NAV[l] ? (NAV[l] === CURP ? navStay : undefined) : preview(l) })) };")
    r = re.search(r"href: x\.label === 'Client panel' \? lk\('Main'\) : '#', go: .*?preview\(x\.label\)", M); assert r
    M = M.replace(r.group(0), "href: NAV2[x.label] ? lk(NAV2[x.label]) : '#', go: NAV2[x.label] ? (NAV2[x.label] === CURP ? navStay : undefined) : preview(x.label)")
    a = '<a href="#" class="nav on" aria-current="page" onClick="{{ stay }}">'
    assert a in M
    M = M.replace(a, '<a href="{{ hrefDev }}" class="nav {{ ovCur }}" aria-current="{{ ovCa }}" onClick="{{ ovGo }}">')
    M = M.replace("Only the Developers overview is designed.", "Every panel page is designed.")
    M = M.replace("    const defs = [", NAVCODE.replace('@@CUR@@', cur) + "    const defs = [", 1)
    tail = "      }\n    };\n  }\n}\n</script>"
    assert tail in M
    M = M.replace(tail, "      }, ...NV, ...(typeof PGX === 'undefined' ? {} : PGX)\n    };\n  }\n}\n</script>", 1)
    return M
def tok(M):
    M = M.replace('--toast-bg:#14181B;', '--toast-ok:#78C9A2;--toast-info:#A3ADB3;--toast-warn:#EBB454;--toast-bad:#F28F85;--toast-bg:#14181B;', 1)
    for a, b in [('success', 'ok'), ('info', 'info'), ('warning', 'warn'), ('error', 'bad')]:
        M = re.sub(r'(\.k-' + a + r'\{--tc:)#[0-9A-Fa-f]{6}\}', r'\1var(--toast-' + b + ')}', M)
    return M
def health_links(M):
    # overview health cards open the real pages
    for lab, pg in [('Errors', 'DevErrors'), ('Background jobs', 'DevJobs'), ('Availability', 'DevUptime'), ('Shards', 'DevShards')]:
        M = M.replace("go: preview('%s') }" % lab, "href: lk('%s') }" % pg)
    return tok(M)
JS = '''  dvInit() { return { x: {} }; }
  dvSet(p) { this.setState({ x: Object.assign({}, this.state.x, p) }); }
'''
def page(name, title, cur, tpl, css, js, vals, stateinit):
    M = BASE
    M = M.replace('</style>', open('../dv2/shared.css').read() + '\n' + open(css).read() + '\n</style>', 1)
    M = re.sub(r'<title>.*?</title>', '<title>Sakutina Panel — ' + title + '</title>', M, 1)
    M = M.replace('</defs></svg>', SYM, 1)
    L = M.split('\n')
    a = next(i for i, l in enumerate(L) if l == '<div class="in">')
    b = next(i for i, l in enumerate(L) if l == '</main>')
    L[a:b] = open(tpl).read().rstrip('\n').split('\n')
    M = '\n'.join(L)
    M = M.replace('this.state = {', 'this.state = { ...this.' + stateinit + '(), ', 1)
    M = M.replace('  renderVals() {', open(js).read() + '  renderVals() {', 1)
    M = nav(M, cur)
    M = M.replace("    const defs = [", open(vals).read() + "    const defs = [", 1)
    return tok(M)
if __name__ == '__main__':
    os.makedirs('out', exist_ok=True)
    meta = json.load(open('src/meta.json'))
    open('src/new.js', 'w').write(JS)
    for k, (title, g) in meta.items():
        M = page(k, title, k, 'src/%s_tpl.html' % k, 'dv3.css', 'src/new.js', 'src/%s_vals.js' % k, 'dvInit')
        open('out/%s.dc.html' % k, 'w').write(M)
        h = {'DevErrors': 1500, 'DevJobs': 1700, 'DevUptime': 1500, 'DevShards': 900, 'DevCommands': 2400, 'DevServers': 900, 'DevGrowth': 1300, 'DevBugs': 800, 'DevDatabase': 1500, 'DevPermissions': 1300}[k]
        open('out/%sMobile.dc.html' % k, 'w').write(open('../dv/DevMobile.dc.html').read().replace('name="Dev"', 'name="%s"' % k).replace('2310', str(h)))
    # permissions with a server already chosen (shows the restricted state)
    open('src/new2.js', 'w').write(JS.replace("{ x: {} }", "{ x: { ps: 'Uwu Server', res: { 'Uwu Server:1011317540510769192': true } } }"))
    M = page('DevPermissionsList', 'Developers · Permissions', 'DevPermissions', 'src/DevPermissions_tpl.html', 'dv3.css', 'src/new2.js', 'src/DevPermissions_vals.js', 'dvInit')
    open('out/DevPermissionsList.dc.html', 'w').write(M)
    open('out/DevPermissionsListMobile.dc.html', 'w').write(open('../dv/DevMobile.dc.html').read().replace('name="Dev"', 'name="DevPermissionsList"').replace('2310', '2300'))
    # rebuild the three older Dev pages with the full nav
    for n, tpl, css, js, vals, si, hh in [('Todo', 'To-Do', 'todo.css', 'todo.js', 'todo_vals.js', 'tkInit', 2200), ('Embeds', 'Embeds', 'emb.css', 'emb.js', 'emb_vals.js', 'emInit', 1400)]:
        pre = '../dv2/'
        M = page(n, tpl, n, pre + n.lower().replace('todo', 'todo') + '_tpl.html' if False else pre + ('todo_tpl.html' if n == 'Todo' else 'emb_tpl.html'), pre + css, pre + js, pre + vals, si)
        open('out/%s.dc.html' % n, 'w').write(M)
        open('out/%sMobile.dc.html' % n, 'w').write(open('../dv/DevMobile.dc.html').read().replace('name="Dev"', 'name="%s"' % n).replace('2310', str(hh)))
    D = BASE.replace('</defs></svg>', SYM, 1)
    D = tok(health_links(nav(D, 'Dev')))
    open('out/Dev.dc.html', 'w').write(D)
    print('built', len(os.listdir('out')))
