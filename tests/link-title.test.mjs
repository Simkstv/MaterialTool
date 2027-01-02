import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import ts from 'typescript'

// Der Titelabruf ruft fremde Adressen auf. Geladen wird die echte Route, nur Netz und Anmeldung sind ersetzt.
const source = readFileSync(new URL('../server/api/link-title.get.ts', import.meta.url), 'utf8')

function load({ dns = {}, pages = {} } = {}) {
  const requests = []
  const lookups = []
  const respond = secure => (options, callback) => {
    const url = `${secure ? 'https' : 'http'}://${options.headers.Host}${options.path}`
    requests.push({ url, address: options.hostname, servername: options.servername })
    const page = pages[url] ?? { status: 404 }
    const response = {
      statusCode: page.status ?? 200,
      headers: { 'content-type': 'text/html', ...page.headers },
      destroy() {},
      async* [Symbol.asyncIterator]() { yield Buffer.from(page.body ?? '') },
    }
    return { on() {}, end: () => queueMicrotask(() => callback(response)) }
  }
  class Resolver {
    cancel() {}
    async resolve4(host) {
      lookups.push(host)
      const answer = dns[host]
      if (!answer) throw new Error('ENOTFOUND')
      // Mehrere Antworten nacheinander stellen einen Namen dar, der sein Ziel wechselt.
      return Array.isArray(answer[0]) ? (answer.length > 1 ? answer.shift() : answer[0]) : answer
    }
  }
  const modules = {
    h3: { defineEventHandler: handler => handler, getQuery: event => event.query },
    '../utils/backend': { requireSession: async () => {} },
    'node:dns/promises': { Resolver },
    'node:net': process.getBuiltinModule('node:net'),
    'node:os': { networkInterfaces: () => ({ eth0: [{ address: '8.8.4.4' }] }) },
    'node:http': { request: respond(false) },
    'node:https': { request: respond(true) },
  }
  const module = { exports: {} }
  vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, {
    module, exports: module.exports, require: name => modules[name], Buffer, URL, AbortSignal,
    useRuntimeConfig: () => ({ linkTitleBlockedHosts: 'eigene.example, 9.9.9.9' }),
  })
  return { title: async url => (await module.exports.default({ query: { url } })).title, requests, lookups }
}

test('Link-Titel: interne Adressen in jeder Schreibweise werden nicht aufgerufen', async () => {
  const route = load()
  for (const url of [
    'http://127.0.0.1/', 'http://127.1/', 'http://2130706433/', 'http://0x7f000001/', 'http://0177.0.0.1/', 'http://169.254.169.254/latest/',
    'http://[::1]/', 'http://[::ffff:127.0.0.1]/', 'http://[fe80::1]/', 'http://[fd00::1]/', 'http://localhost/', 'http://backend/', 'http://a.localhost/',
    'http://db.internal/', 'http://router.lan/', 'http://nas.local/', 'http://example.org./', 'http://example.org:5000/', 'https://example.org:80/',
    'http://a:b@example.org/', 'ftp://example.org/', 'file:///etc/passwd', 'gopher://example.org/', 'http://１２７.０.０.１/', 'https://eigene.example/', 'https://api.eigene.example/',
  ])
    assert.equal(await route.title(url), null, url)
  assert.deepEqual(route.requests, [])
  assert.deepEqual(route.lookups, [])
})

test('Link-Titel: Namen mit internen Zielen werden abgelehnt, auch wenn nur eine Antwort intern ist', async () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '8.8.4.4', '9.9.9.9']) {
    const route = load({ dns: { 'boese.example': ['93.184.215.14', address] } })
    assert.equal(await route.title('http://boese.example/'), null, address)
    assert.deepEqual(route.requests, [], address)
  }
})

test('Link-Titel: verbindet mit der geprüften Adresse und löst nicht erneut auf', async () => {
  const route = load({
    dns: { 'wechsel.example': [['93.184.215.14'], ['127.0.0.1']] },
    pages: { 'https://wechsel.example/a?b=1': { body: '<TITLE>Zeltplatz &amp; Küche</TITLE>' } },
  })
  assert.equal(await route.title('https://wechsel.example/a?b=1'), 'Zeltplatz & Küche')
  assert.deepEqual(route.lookups, ['wechsel.example'])
  assert.deepEqual(route.requests, [{ url: 'https://wechsel.example/a?b=1', address: '93.184.215.14', servername: 'wechsel.example' }])
})

test('Link-Titel: jede Weiterleitung wird neu geprüft', async () => {
  const dns = () => ({ 'start.example': ['93.184.215.14'], 'ziel.example': ['93.184.215.15'], 'intern.example': ['10.0.0.5'] })
  const from = (location, status = 302) => ({ 'https://start.example/': { status, headers: { location } } })
  for (const location of ['http://ziel.example/', 'https://127.0.0.1/', 'https://[::1]/', 'https://intern.example/', 'https://ziel.example:8443/', 'file:///etc/passwd', 'https://start.example/']) {
    const route = load({ dns: dns(), pages: from(location) })
    assert.equal(await route.title('https://start.example/'), null, location)
    assert.ok(route.requests.length <= 4, `${location}: höchstens drei Weiterleitungen`)
    assert.ok(route.requests.every(request => request.address === '93.184.215.14'), location)
  }
  const route = load({ dns: dns(), pages: { ...from('//ziel.example/x', 307), 'https://ziel.example/x': { body: '<title>Ziel</title>' } } })
  assert.equal(await route.title('https://start.example/'), 'Ziel')

  // Zwischen Start und Weiterleitung zeigt derselbe Name plötzlich nach innen.
  const rebinding = load({ dns: { 'start.example': [['93.184.215.14'], ['127.0.0.1']] }, pages: from('/weiter') })
  assert.equal(await rebinding.title('https://start.example/'), null)
  assert.equal(rebinding.requests.length, 1)
})

test('Link-Titel: Titel wird erkannt und eine präparierte Seite hält den Server nicht auf', async () => {
  const read = async body => load({ dns: { 'a.example': ['93.184.215.14'] }, pages: { 'https://a.example/': { body } } }).title('https://a.example/')
  assert.equal(await read('<head><meta charset="utf-8"><title>T</title><meta property="og:title" content="Vorschau">'), 'Vorschau')
  assert.equal(await read('<META content=\'Umgekehrt\' name="x" PROPERTY="og:title"/>'), 'Umgekehrt')
  assert.equal(await read('<meta property="og:title" content=""><title lang="de">\n Lager\n 2027 </title>'), 'Lager 2027')
  assert.equal(await read('<meta property="og:image" content="Bild"><title>T</title>'), 'T')
  assert.equal(await read('<title>offen'), null)
  assert.equal(await read('kein HTML'), null)

  for (const part of ['<meta property="og:title" ', '<meta content="x" ', '<meta content="x ', '<title>', '<title ', '<meta>', 'property="og:title" content="']) {
    const started = performance.now()
    await read('<meta ' + part.repeat(Math.ceil(64 * 1024 / part.length)))
    await read(part.repeat(Math.ceil(64 * 1024 / part.length)) + '>')
    assert.ok(performance.now() - started < 500, part)
  }
})
