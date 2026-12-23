// Regras do aplicativo: datas, parcelas, recorrência, totais e junção de dados.
// Não depende da tela. Valores sempre em centavos; datas sempre "AAAA-MM-DD".
(function (raiz) {
  'use strict';

  const dois = (n) => String(n).padStart(2, '0');
  const partes = (d) => d.split('-').map(Number);

  function hoje(agora = new Date()) {
    return `${agora.getFullYear()}-${dois(agora.getMonth() + 1)}-${dois(agora.getDate())}`;
  }

  function somaDias(data, n) {
    const [a, m, d] = partes(data);
    return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10);
  }

  // Dia 31 vira o último dia nos meses mais curtos.
  function somaMeses(data, n) {
    const [a, m, d] = partes(data);
    const total = a * 12 + (m - 1) + n;
    const ano = Math.floor(total / 12);
    const mes = total % 12;
    const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
    return `${ano}-${dois(mes + 1)}-${dois(Math.min(d, ultimo))}`;
  }

  function diasEntre(de, ate) {
    return Math.round((Date.parse(ate) - Date.parse(de)) / 86400000);
  }

  // Aceita "1.234,56", "1234,56", "1234.56", "1.234" e "R$ 50". Devolve centavos ou null.
  function lerValor(texto) {
    let s = String(texto).replace(/[R$\s]/g, '');
    if (!/^[\d.,]+$/.test(s)) return null;
    if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    else if (!/^\d+\.\d{1,2}$/.test(s)) s = s.replace(/\./g, '');
    const n = Number(s);
    return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : null;
  }

  // Aceita "3", "2,5", "2.5" e "1.000" (mil). Devolve número ou null.
  function lerQuantidade(texto) {
    let s = String(texto).trim();
    if (/^\d{1,3}(\.\d{3})+(,\d{1,3})?$/.test(s)) s = s.replace(/\./g, '');
    if (!/^\d+([.,]\d{1,3})?$/.test(s)) return null;
    const n = Number(s.replace(',', '.'));
    return n > 0 && n <= 1000000 ? n : null;
  }

  const PASSO = {
    semanal: (d, i) => somaDias(d, 7 * i),
    quinzenal: (d, i) => somaDias(d, 14 * i),
    mensal: somaMeses,
    anual: (d, i) => somaMeses(d, 12 * i),
  };

  function vencimento(c, i) {
    return c.tipo === 'recorrente' ? PASSO[c.frequencia](c.inicio, i) : somaMeses(c.inicio, i);
  }

  // Os centavos que sobram da divisão entram nas primeiras parcelas.
  function valorBase(c, i) {
    if (c.tipo === 'recorrente' || c.valorPor === 'parcela') return c.valor;
    const q = Math.floor(c.valor / c.parcelas);
    return q + (i < c.valor - q * c.parcelas ? 1 : 0);
  }

  function montar(c, i, data, dia) {
    const o = (c.ocorrencias || {})[i] || {};
    const valor = o.pago && o.valorPago != null ? o.valorPago : (o.ajuste ?? valorBase(c, i));
    let situacao = 'aberta';
    if (o.pago) situacao = 'paga';
    else if (data < dia) situacao = 'atrasada';
    else if (data === dia) situacao = 'hoje';
    return {
      conta: c, id: c.id, i, data, valor, situacao, pagoEm: o.pagoEm || null,
      parcela: c.tipo === 'recorrente' ? 'Recorrente' : c.parcelas > 1 ? `${i + 1} de ${c.parcelas}` : 'À vista',
    };
  }

  // Todos os vencimentos entre duas datas (inclusive), em ordem.
  function vencimentos(contas, de, ate, dia = hoje()) {
    const lista = [];
    for (const c of contas) {
      if (c.excluida) continue;
      const max = c.tipo === 'recorrente' ? 5000 : c.parcelas;
      for (let i = 0; i < max; i++) {
        const data = vencimento(c, i);
        if (data > ate || (c.tipo === 'recorrente' && c.fim && data > c.fim)) break;
        if (data >= de) lista.push(montar(c, i, data, dia));
      }
    }
    return lista.sort((a, b) => a.data.localeCompare(b.data) || a.conta.fornecedor.localeCompare(b.conta.fornecedor));
  }

  const fimDoMes = (mes) => somaDias(somaMeses(`${mes}-01`, 1), -1);
  const doMes = (contas, mes, dia) => vencimentos(contas, `${mes}-01`, fimDoMes(mes), dia);
  const soma = (lista) => lista.reduce((t, v) => t + v.valor, 0);

  function resumoEntre(contas, de, ate, dia) {
    const lista = vencimentos(contas, de, ate, dia);
    const pagas = lista.filter((v) => v.situacao === 'paga');
    const total = soma(lista);
    const pago = soma(pagas);
    return { lista, total, pago, falta: total - pago, quantas: lista.length, quantasPagas: pagas.length };
  }

  const resumo = (contas, mes, dia) => resumoEntre(contas, `${mes}-01`, fimDoMes(mes), dia);

  const atrasadas = (contas, dia) =>
    vencimentos(contas, '0000-01-01', somaDias(dia, -1), dia).filter((v) => v.situacao !== 'paga');

  // Junta os dados de dois aparelhos: vale a alteração mais recente de cada
  // conta ou produto e, separadamente, de cada parcela.
  function juntar(a, b) {
    const mapa = new Map();
    for (const c of [...a, ...b]) {
      const outro = mapa.get(c.id);
      if (!outro) { mapa.set(c.id, c); continue; }
      const base = c.alterada > outro.alterada ? c : outro;
      if (!c.ocorrencias && !outro.ocorrencias) { mapa.set(c.id, base); continue; }
      const ocorrencias = { ...outro.ocorrencias };
      for (const [i, o] of Object.entries(c.ocorrencias || {})) {
        if (!ocorrencias[i] || o.t > ocorrencias[i].t) ocorrencias[i] = o;
      }
      mapa.set(c.id, { ...base, ocorrencias });
    }
    return [...mapa.values()].sort((x, y) => x.id.localeCompare(y.id));
  }

  // "valor" é sempre o total; "unitario" e "quantidade" só existem quando a quantidade não é 1.
  // Valor 0 quer dizer "ainda sem valor".
  function contaValida(c) {
    const data = (d) => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d) && !Number.isNaN(Date.parse(d));
    return !!c && typeof c.id === 'string' && typeof c.fornecedor === 'string' && typeof c.produto === 'string'
      && Number.isInteger(c.valor) && c.valor >= 0 && data(c.inicio) && Number.isFinite(c.alterada)
      && (c.quantidade == null || (Number.isFinite(c.quantidade) && c.quantidade > 0 && Number.isInteger(c.unitario) && c.unitario >= 0))
      && (c.tipo === 'recorrente' ? Object.hasOwn(PASSO, c.frequencia) && (!c.fim || data(c.fim))
        : c.tipo === 'parcelada' && Number.isInteger(c.parcelas) && c.parcelas >= 1 && c.parcelas <= 420);
  }

  const produtoValido = (p) => !!p && typeof p.id === 'string' && typeof p.nome === 'string' && !!p.nome
    && typeof p.fornecedor === 'string' && Number.isFinite(p.alterada);

  const api = { hoje, somaDias, somaMeses, diasEntre, lerValor, lerQuantidade, vencimento, valorBase, vencimentos, fimDoMes, doMes, soma, resumo, resumoEntre, atrasadas, juntar, contaValida, produtoValido };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else raiz.Regras = api;
})(globalThis);
