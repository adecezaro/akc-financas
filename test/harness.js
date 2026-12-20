/* AKC Finanças - motor de cálculo (porte fiel do servidor antigo, Código.gs). Funções puras: recebem os dados em memória. */
(function (root) {
  'use strict';
  var BASE_BANCO = 'Banco do Brasil', BASE_CONTA = 'Cartão de Crédito';
  function norm_(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim(); }
  function num_(v) {
    if (typeof v === 'number') return v;
    var s = String(v == null ? '' : v).replace(/[^0-9,.\-]/g, '');
    if (s === '') return 0;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var n = parseFloat(s); return isNaN(n) ? 0 : n;
  }
  function r2_(n) { return Math.round(n * 100) / 100; }
  function P_(iso) { var p = iso.split('-'); return { y: +p[0], m: +p[1], d: +p[2] }; }
  function iso_(y, m, d) { return y + '-' + ('0' + m).slice(-2) + '-' + ('0' + d).slice(-2); }
  function dim_(y, m) { return new Date(y, m, 0).getDate(); }
  function dias_(a, b) { var x = P_(a), y = P_(b); return Math.round((Date.UTC(y.y, y.m - 1, y.d) - Date.UTC(x.y, x.m - 1, x.d)) / 86400000); }
  function addMes_(y, m, k) { var t = y * 12 + (m - 1) + k; return { y: Math.floor(t / 12), m: (t % 12) + 1 }; }
  function hojeSP_() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }

  /* D = { L: lançamentos [{id,data,desc,valor,banco,conta,tipo,grupo,cat,parcela,obs}], C: contas, K: categorias, X: fixos, prefs, base, fech } */
  function make(D, hojeFn) {
    var hoje_ = hojeFn || hojeSP_;
    function lanc_() { return D.L; }
    function cats_() { return D.K.map(function (r) { return { grupo: r.grupo, cat: r.cat, nat: r.nat }; }); }
    function contas_() {
      return D.C.map(function (r) { return { banco: r.banco, conta: r.conta, tipo: r.tipo, dia: (r.dia === '' || r.dia == null) ? null : num_(r.dia), ehCartao: String(r.tipo).indexOf('Cartão') === 0 }; });
    }
    function fixos_() {
      return D.X.map(function (r) { return { linha: r.ordem, nome: r.nome, banco: r.banco, conta: r.conta, dia: (r.dia === '' || r.dia == null) ? null : num_(r.dia), valor: num_(r.valor), obs: r.obs || '' }; });
    }
    function prefs_() { return D.prefs || {}; }
    function fechOv_() { var o = {}, m = (D.fech && D.fech.porMes) || {}; Object.keys(m).forEach(function (k) { o[k] = num_(m[k]); }); return o; }
    function baseValor_() { return num_((D.base && D.base.valor) || 0); }
    function fechDia_(c, y, m, ov) {
      var k = c.banco + '|' + c.conta + '|' + y + '-' + ('0' + m).slice(-2);
      var d = ov[k] !== undefined ? ov[k] : c.dia;
      if (!d) d = 28;
      return Math.min(d, dim_(y, m));
    }
    function proxFech_(c, hoje, ov) {
      var t = P_(hoje), d = fechDia_(c, t.y, t.m, ov);
      if (t.d <= d) return iso_(t.y, t.m, d);
      var n = addMes_(t.y, t.m, 1);
      return iso_(n.y, n.m, fechDia_(c, n.y, n.m, ov));
    }
    function saldoConta_(L, banco, conta) {
      var s = 0;
      L.forEach(function (r) { if (r.banco === banco && r.conta === conta) s += r.valor; });
      return r2_(s);
    }
    function init_() {
      var L = lanc_(), last = {}, cnt = {};
      L.forEach(function (r) {
        if (r.tipo !== 'Despesa') return;
        var k = norm_(r.desc); cnt[k] = (cnt[k] || 0) + 1;
        last[k] = { desc: r.desc, grupo: r.grupo, cat: r.cat, banco: r.banco, conta: r.conta, valor: Math.abs(r.valor) };
      });
      var ks = Object.keys(last).sort(function (a, b) { return cnt[b] - cnt[a]; });
      var sug = ks.slice(0, 500).map(function (k) { var o = last[k]; o.usos = cnt[k]; return o; });
      return { cats: cats_(), contas: contas_(), sug: sug, atalhos: sug.slice(0, 12), hoje: hoje_() };
    }
    function inicio_() {
      var L = lanc_(), C = contas_(), F = fixos_(), pf = prefs_(), ov = fechOv_(), h = hoje_();
      var card = C.filter(function (c) { return c.banco === BASE_BANCO && c.conta === BASE_CONTA; })[0];
      var fech = proxFech_(card, h, ov), dias = dias_(h, fech) + 1;
      var devida = -saldoConta_(L, BASE_BANCO, BASE_CONTA);
      var ccBB = saldoConta_(L, BASE_BANCO, 'Conta Corrente');
      var base = pf.baseTipo === 'saldo' ? r2_(ccBB + num_(pf.baseAjuste || 0)) : baseValor_();
      var prev = [], fora = [], tot = 0, t = P_(h);
      F.forEach(function (f) {
        var item = { nome: f.nome, banco: f.banco, conta: f.conta, dia: f.dia, valor: f.valor };
        if (f.banco === BASE_BANCO && f.conta === BASE_CONTA) {
          if (!f.dia) return;
          var dt = iso_(t.y, t.m, Math.min(f.dia, dim_(t.y, t.m)));
          if (dt <= h) { var n = addMes_(t.y, t.m, 1); dt = iso_(n.y, n.m, Math.min(f.dia, dim_(n.y, n.m))); }
          if (dt > h && dt < fech) { item.data = dt; prev.push(item); tot += f.valor; }
          return;
        }
        fora.push(item);
      });
      prev.sort(function (a, b) { return a.data < b.data ? -1 : 1; });
      var cof = 0;
      C.forEach(function (c) { if (c.tipo === 'Cofrinho' && c.conta !== 'Aplicado') cof += saldoConta_(L, c.banco, c.conta); });
      var faturas = C.filter(function (c) { return c.ehCartao; }).map(function (c) {
        return { banco: c.banco, conta: c.conta, aberta: -saldoConta_(L, c.banco, c.conta), fecha: proxFech_(c, h, ov) };
      });
      var sobra = r2_(base - tot - devida);
      return {
        hoje: h, pode: r2_(sobra / dias), sobra: sobra, dias: dias, fecha: fech, base: r2_(base), baseTipo: pf.baseTipo || 'fixo',
        devida: r2_(devida), previstos: prev, totalPrev: r2_(tot), fora: fora, faturas: faturas, media: num_(pf.mediaFatura), medFat: medFat_(L, C, h, ov),
        pct: base > 0 ? Math.round(devida / base * 100) : 0,
        saldos: { contaCorrente: ccBB, cofrinhos: r2_(cof), aplicado: saldoConta_(L, BASE_BANCO, 'Aplicado') }
      };
    }
    function resumo_() {
      var L = lanc_(), C = contas_(), h = hoje_(), ov = fechOv_();
      return C.map(function (c) {
        return { banco: c.banco, conta: c.conta, tipo: c.tipo, ehCartao: c.ehCartao, saldo: saldoConta_(L, c.banco, c.conta), fecha: c.ehCartao ? proxFech_(c, h, ov) : null };
      });
    }
    function extrato_(d) {
      var ym = d.ym || hoje_().slice(0, 7), dsp = 0, rec = 0;
      var L = lanc_().filter(function (r) { return r.data.slice(0, 7) === ym; }).map(function (r) { return Object.assign({}, r); });
      L.forEach(function (r) { if (r.tipo === 'Despesa') dsp += r.valor; else if (r.tipo === 'Receita') rec += r.valor; });
      L.sort(function (a, b) { return a.data < b.data ? 1 : a.data > b.data ? -1 : b.id - a.id; });
      return { ym: ym, despesas: r2_(-dsp), receitas: r2_(rec), itens: L };
    }
    function analises_(d) {
      var ym = d.ym || hoje_().slice(0, 7), g = {}, tot = 0, ms = {};
      lanc_().forEach(function (r) {
        if (r.tipo !== 'Despesa') return;
        var k = r.data.slice(0, 7); ms[k] = (ms[k] || 0) - r.valor;
        if (k !== ym) return;
        var v = -r.valor; tot += v;
        var G = g[r.grupo] || (g[r.grupo] = { grupo: r.grupo, total: 0, c: {} });
        G.total += v; G.c[r.cat] = (G.c[r.cat] || 0) + v;
      });
      var grupos = Object.keys(g).map(function (k) {
        var G = g[k];
        return { grupo: G.grupo, total: r2_(G.total), cats: Object.keys(G.c).map(function (c) { return { cat: c, total: r2_(G.c[c]) }; }).sort(function (a, b) { return b.total - a.total; }) };
      }).sort(function (a, b) { return b.total - a.total; });
      var p = P_(ym + '-01'), meses = [];
      for (var i = 11; i >= 0; i--) { var m = addMes_(p.y, p.m, -i), k2 = m.y + '-' + ('0' + m.m).slice(-2); meses.push({ ym: k2, total: r2_(ms[k2] || 0) }); }
      return { ym: ym, total: r2_(tot), grupos: grupos, meses: meses };
    }
    function config_() {
      var pf = prefs_();
      return { categorias: cats_(), contas: contas_(), fixos: fixos_(), fechOv: fechOv_(), base: { valor: baseValor_(), tipo: pf.baseTipo || 'fixo', ajuste: num_(pf.baseAjuste || 0), saldo: saldoConta_(lanc_(), BASE_BANCO, 'Conta Corrente') }, media: num_(pf.mediaFatura) };
    }
    function contasGraf_() {
      var L = lanc_(), C = contas_(), h = hoje_(), ov = fechOv_(), t = P_(h);
      var ini = L.reduce(function (a, r) { return r.data < a ? r.data : a; }, h), p0 = P_(ini), meses = [], y = p0.y, m = p0.m;
      while (y * 12 + m <= t.y * 12 + t.m) { meses.push(y + '-' + ('0' + m).slice(-2)); var nx = addMes_(y, m, 1); y = nx.y; m = nx.m; }
      if (meses.length > 24) meses = meses.slice(-24);
      var idx = {}; C.forEach(function (c, i) { idx[c.banco + '|' + c.conta] = i; });
      var mov = C.map(function () { return meses.map(function () { return 0; }); }), antes = C.map(function () { return 0; }), saldo = C.map(function () { return 0; });
      L.forEach(function (r) {
        if (r.data > h) return;
        var i = idx[r.banco + '|' + r.conta]; if (i === undefined) return;
        saldo[i] += r.valor;
        var k = meses.indexOf(r.data.slice(0, 7));
        if (k >= 0) mov[i][k] += r.valor; else antes[i] += r.valor;
      });
      var contas = C.map(function (c, i) {
        var acc = antes[i], serie = mov[i].map(function (v) { acc += v; return r2_(acc); });
        var o = { banco: c.banco, conta: c.conta, tipo: c.tipo, ehCartao: c.ehCartao, saldo: r2_(saldo[i]), serie: serie };
        if (c.ehCartao) {
          var fech = proxFech_(c, h, ov), pf = P_(fech), pm = addMes_(pf.y, pf.m, -1), ini2 = iso_(pm.y, pm.m, fechDia_(c, pm.y, pm.m, ov)), cat = {};
          L.forEach(function (r) { if (r.banco === c.banco && r.conta === c.conta && r.tipo !== 'Interno' && r.data > ini2 && r.data <= fech) { var k = r.grupo + '|' + r.cat; cat[k] = (cat[k] || 0) - r.valor; } });
          o.fecha = fech; o.ini = ini2;
          o.cats = Object.keys(cat).map(function (k) { var p = k.split('|'); return { grupo: p[0], cat: p[1], valor: r2_(cat[k]) }; }).filter(function (x) { return x.valor > 0.004; }).sort(function (a, b) { return b.valor - a.valor; });
          o.faturas = fatCartao_(L, c, h, ov, 12);
        }
        return o;
      });
      return { hoje: h, meses: meses, contas: contas };
    }
    function fatCartao_(L, c, h, ov, n) {
      var fech = proxFech_(c, h, ov), pf = P_(fech), ini = null, fat = [];
      L.forEach(function (r) { if (r.banco === c.banco && r.conta === c.conta && (!ini || r.data < ini)) ini = r.data; });
      for (var j = n; j >= 0; j--) {
        var a = addMes_(pf.y, pf.m, -j), b = addMes_(a.y, a.m, -1), fim = iso_(a.y, a.m, fechDia_(c, a.y, a.m, ov)), i3 = iso_(b.y, b.m, fechDia_(c, b.y, b.m, ov)), sm = 0;
        L.forEach(function (r) { if (r.banco === c.banco && r.conta === c.conta && r.data > i3 && r.data <= fim && (r.tipo !== 'Interno' || r.valor < 0)) sm -= r.valor; });
        fat.push({ ym: a.y + '-' + ('0' + a.m).slice(-2), valor: r2_(sm), aberta: j === 0, parcial: !ini || ini > i3 });
      }
      return fat;
    }
    function medFat_(L, C, h, ov) {
      return C.filter(function (c) { return c.ehCartao; }).map(function (c) { return { banco: c.banco, conta: c.conta, faturas: fatCartao_(L, c, h, ov, 12) }; });
    }
    function temCat_(grupo, cat) { if (!cats_().some(function (c) { return c.grupo === grupo && c.cat === cat; })) throw new Error('Categoria não cadastrada: ' + grupo + ' / ' + cat); }
    function temConta_(banco, conta) { if (!contas_().some(function (c) { return c.banco === banco && c.conta === conta; })) throw new Error('Conta não cadastrada: ' + banco + ' / ' + conta); }
    /* monta as linhas de um novo lançamento (sem ids): [data, desc, valor, banco, conta, tipo, grupo, cat, parcela, obs] */
    function salvarLinhas_(o) {
      var tipo = o.tipo, valor = r2_(Math.abs(num_(o.valor)));
      if (!(valor > 0)) throw new Error('Informe um valor maior que zero.');
      var data = o.data || hoje_();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data inválida.');
      var desc = String(o.desc || '').trim(), obs = String(o.obs || ''), rows = [];
      if (tipo === 'Transferencia') {
        desc = desc || 'Transferência';
        temConta_(o.deBanco, o.deConta); temConta_(o.paraBanco, o.paraConta);
        if (o.deBanco === o.paraBanco && o.deConta === o.paraConta) throw new Error('Origem e destino são iguais.');
        rows.push([data, desc, -valor, o.deBanco, o.deConta, 'Interno', 'Interno', 'Movimentações internas', '', obs]);
        rows.push([data, desc, valor, o.paraBanco, o.paraConta, 'Interno', 'Interno', 'Movimentações internas', '', obs]);
      } else if (tipo === 'Despesa' || tipo === 'Receita') {
        if (!desc) throw new Error('Informe a descrição.');
        temCat_(o.grupo, o.cat); temConta_(o.banco, o.conta);
        var n = tipo === 'Despesa' ? Math.min(Math.max(parseInt(o.parcelas, 10) || 1, 1), 48) : 1;
        var sinal = tipo === 'Despesa' ? -1 : 1, p = r2_(valor / n), acum = 0;
        for (var i = 0; i < n; i++) {
          var v = i < n - 1 ? p : r2_(valor - acum); acum = r2_(acum + v);
          var dt = data;
          if (i > 0) { var q = P_(data), mm = addMes_(q.y, q.m, i); dt = iso_(mm.y, mm.m, Math.min(q.d, dim_(mm.y, mm.m))); }
          rows.push([dt, desc, sinal * v, o.banco, o.conta, tipo, o.grupo, o.cat, n > 1 ? (i + 1) + '/' + n : '', obs]);
        }
      } else throw new Error('Tipo inválido.');
      return rows;
    }
    function atualizarCampos_(d) {
      var r = lanc_().filter(function (x) { return x.id === Number(d.id); })[0];
      if (!r) throw new Error('Lançamento não encontrado.');
      if (r.tipo === 'Interno') throw new Error('Transferências só podem ser excluídas.');
      var o = d.dados || {}, valor = r2_(Math.abs(num_(o.valor)));
      if (!(valor > 0)) throw new Error('Informe um valor maior que zero.');
      if (o.tipo !== 'Despesa' && o.tipo !== 'Receita') throw new Error('Tipo inválido.');
      temCat_(o.grupo, o.cat); temConta_(o.banco, o.conta);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(o.data || '')) throw new Error('Data inválida.');
      return { id: r.id, data: o.data, desc: String(o.desc || '').trim(), valor: (o.tipo === 'Despesa' ? -1 : 1) * valor, banco: o.banco, conta: o.conta, tipo: o.tipo, grupo: o.grupo, cat: o.cat, parcela: r.parcela, obs: String(o.obs || '') };
    }
    return { hoje_: hoje_, init: init_, inicio: inicio_, resumo: resumo_, extrato: extrato_, analises: analises_, config: config_, contas: contasGraf_, salvarLinhas: salvarLinhas_, atualizarCampos: atualizarCampos_, cats: cats_, contasLista: contas_, fixos: fixos_, fechOv: fechOv_, num: num_, r2: r2_, P: P_, dim: dim_, norm: norm_ };
  }
  var api = { make: make, num: num_, r2: r2_ };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.AKCcalc = api;
})(typeof window !== 'undefined' ? window : globalThis);

;(async()=>{const o=window.__o,C=window.AKCcalc,out=[];
const L=[];Object.values(o.ex).forEach(e=>e.itens.forEach(i=>{const x=Object.assign({},i);delete x.linha;L.push(x)}));
L.sort((a,b)=>a.id-b.id);
const fx=o.cfg.fixos.map((f,i)=>Object.assign({},f,{ordem:f.linha}));
const D={L,K:o.cfg.categorias,C:o.cfg.contas,X:fx,prefs:{baseTipo:o.cfg.base.tipo,baseAjuste:o.cfg.base.ajuste,mediaFatura:o.cfg.media},base:{valor:o.cfg.base.valor},fech:{porMes:o.cfg.fechOv}};
const e=C.make(D,()=>o.init.hoje);
const norm=v=>JSON.stringify(v,(k,x)=>k==='linha'?undefined:x);
const cmp=(n,a,b)=>{const A=norm(a),B=norm(b);out.push(n+':'+(A===B?'OK':'DIFF'));if(A!==B){let i=0;while(A[i]===B[i])i++;out.push('  old:'+B.slice(Math.max(0,i-60),i+120));out.push('  new:'+A.slice(Math.max(0,i-60),i+120));}};
cmp('init',e.init(),o.init);cmp('inicio',e.inicio(),o.ini);cmp('resumo',e.resumo(),o.res);cmp('contas',e.contas(),o.con);cmp('config',e.config(),o.cfg);
let ne=0,na=0;Object.keys(o.ex).forEach(k=>{if(norm(e.extrato({ym:k}))!==norm(o.ex[k]))ne++;if(norm(e.analises({ym:k}))!==norm(o.an[k]))na++;});
out.push('extratos diff:'+ne+' analises diff:'+na+' de '+Object.keys(o.ex).length+' L='+L.length);
window.__r=out.join('\n')})();'ok'
