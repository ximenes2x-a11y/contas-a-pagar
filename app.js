(function () {
  'use strict';
  const R = Regras;
  const $ = (s, onde = document) => onde.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const reais = (c) => (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
  const valorTxt = (c) => (c ? reais(c) : 'Sem valor');
  const emCampo = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
  const utc = (d) => new Date(`${d}T00:00:00Z`);
  const dataBR = (d) => utc(d).toLocaleDateString('pt-BR', { timeZone: 'UTC' });
  const nomeMes = (m, ano = true) => {
    const s = utc(`${m}-01`).toLocaleDateString('pt-BR', { month: 'long', ...(ano && { year: 'numeric' }), timeZone: 'UTC' });
    return s[0].toUpperCase() + s.slice(1);
  };
  const mesCurto = (d) => utc(d).toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' }).replace('.', '');
  const contasN = (n) => `${n} ${n === 1 ? 'conta' : 'contas'}`;
  const FREQ = { semanal: 'toda semana', quinzenal: 'a cada 14 dias', mensal: 'todo mês', anual: 'todo ano' };

  // ---------- Dados ----------
  const ler = (k, padrao) => { try { return JSON.parse(localStorage.getItem(k)) ?? padrao; } catch { return padrao; } };
  const gravar = (k, v) => {
    try { localStorage.setItem(k, JSON.stringify(v)); return true; }
    catch { avisar('Não foi possível salvar neste aparelho. O armazenamento do navegador está cheio ou bloqueado.'); return false; }
  };
  const lerContas = () => ler('contas', []).filter(R.contaValida);
  const lerProdutos = () => ler('produtos', []).filter(R.produtoValido);
  let contas = lerContas();
  let produtos = lerProdutos();
  let cfg = { antecedencia: 1, ...ler('ajustes', {}) };
  let tela = 'mes';
  let mes = R.hoje().slice(0, 7);
  let periodo = null; // { de, ate } quando a estimativa não é a do mês
  let buscaProduto = '';
  let filtros = { modo: 'vencimento', busca: '', situacao: 'todas', tipo: 'todos', periodo: null };
  let editando = null;
  let estadoSync = '';

  function mudarContas(novas) {
    contas = novas;
    gravar('contas', contas);
    desenhar();
    agendarSync();
  }
  function mudarProdutos(novos) {
    produtos = novos;
    gravar('produtos', produtos);
    desenhar();
    agendarSync();
  }
  const trocar = (id, f) => mudarContas(contas.map((c) => (c.id === id ? f(c) : c)));
  const faltaValor = (c) => !c.excluida && !c.valor;
  // Com quantidade, o valor informado é o de cada unidade.
  const comValor = (c, valor) => ({
    ...c,
    ...(c.quantidade ? { unitario: valor, valor: Math.max(1, Math.round(valor * c.quantidade)) } : { valor, ...(c.tipo === 'parcelada' && { valorPor: 'parcela' }) }),
    alterada: Date.now(),
  });
  const numero = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 });
  const textoQtd = (c) => (c.quantidade ? (c.unitario ? `${numero(c.quantidade)} × ${reais(c.unitario)}` : `Quantidade: ${numero(c.quantidade)}`) : '');
  const produtoQtd = (c) => [c.produto, textoQtd(c)].filter(Boolean).join(' · ');
  const mudarParcela = (id, i, dados) => trocar(id, (c) => ({
    ...c, ocorrencias: { ...c.ocorrencias, [i]: { ...(c.ocorrencias || {})[i], ...dados, t: Date.now() } },
  }));

  // ---------- Telas ----------
  const SIT = { atrasada: 'Atrasada', hoje: 'Vence hoje', aberta: 'A pagar', paga: 'Paga' };

  function folha(v) {
    const paga = v.situacao === 'paga';
    const nota = v.situacao === 'atrasada' ? ` · <span class="sit">${atraso(v.data)}</span>` : '';
    return `<li class="folha ${v.situacao}">
      <div class="canhoto"><b>${v.data.slice(8)}</b><small>${mesCurto(v.data)}</small></div>
      <button type="button" class="corpo" data-acao="detalhe" data-id="${esc(v.id)}" data-i="${v.i}">
        <strong>${esc(v.conta.fornecedor)}</strong>
        <span class="det">${produtoQtd(v.conta) ? `${esc(produtoQtd(v.conta))} · ` : ''}${v.parcela}${nota}</span>
        <span class="val">${valorTxt(v.valor)}</span>
      </button>
      <button type="button" class="pagar" data-acao="situacao" data-id="${esc(v.id)}" data-i="${v.i}"
        title="${paga ? 'Clique para voltar para A PAGAR' : 'Clique quando pagar'}" aria-label="${paga ? 'PAGA. Voltar para a pagar' : 'A PAGAR. Marcar como paga'}: ${esc(v.conta.fornecedor)}">${paga ? 'PAGA' : 'A PAGAR'}</button>
    </li>`;
  }
  const atraso = (d) => { const n = R.diasEntre(d, R.hoje()); return n === 1 ? '1 dia de atraso' : `${n} dias de atraso`; };
  const grupo = (titulo, lista) => (lista.length
    ? `<section class="grupo"><h3>${titulo}<span>${reais(R.soma(lista))}</span></h3><ul class="itens">${lista.map(folha).join('')}</ul></section>` : '');

  const textoPeriodo = (p) => (p.de === p.ate ? dataBR(p.de) : `${p.de.slice(0, 4) === p.ate.slice(0, 4) ? dataBR(p.de).slice(0, 5) : dataBR(p.de)} a ${dataBR(p.ate)}`);

  function telaMes() {
    const dia = R.hoje();
    const atual = dia.slice(0, 7);
    const r = periodo ? R.resumoEntre(contas, periodo.de, periodo.ate, dia) : R.resumo(contas, mes, dia);
    const atrasadas = R.atrasadas(contas, dia);
    const venceHoje = R.vencimentos(contas, dia, dia, dia).filter((v) => v.situacao === 'hoje');
    const breve = cfg.antecedencia
      ? R.vencimentos(contas, R.somaDias(dia, 1), R.somaDias(dia, cfg.antecedencia), dia).filter((v) => v.situacao === 'aberta') : [];
    const por = (s) => r.lista.filter((v) => v.situacao === s);
    const anteriores = !periodo && mes === atual ? atrasadas.filter((v) => v.data < `${mes}-01`) : [];
    const alerta = (classe, titulo, lista) => (lista.length
      ? `<div class="alerta ${classe}"><strong>${titulo}${R.soma(lista) ? `: ${reais(R.soma(lista))}` : ''}</strong><span>${lista.slice(0, 3).map((v) => esc(v.conta.fornecedor)).join(', ')}${lista.length > 3 ? ` e mais ${lista.length - 3}` : ''}</span></div>` : '');
    const semValor = contas.filter(faltaValor).length;
    const semValorNoMes = r.lista.filter((v) => !v.valor).length;
    const proximos = [1, 2, 3, 4, 5, 6].map((n) => R.somaMeses(`${atual}-01`, n).slice(0, 7));

    return `
    <div class="navmes">
      ${periodo ? `<h2 class="faixa">${textoPeriodo(periodo)}</h2>
      <button type="button" data-acao="limpar-periodo">Voltar ao mês</button>`
      : `<button type="button" data-acao="mes" data-n="-1" aria-label="Mês anterior">‹</button>
      <h2>${nomeMes(mes)}</h2>
      <button type="button" data-acao="mes" data-n="1" aria-label="Próximo mês">›</button>
      ${mes !== atual ? '<button type="button" data-acao="mes-atual">Voltar ao mês atual</button>' : ''}`}
    </div>
    <div class="colunas"><div>
      ${alerta('atraso', `${contasN(atrasadas.length)} em atraso`, atrasadas)}
      ${alerta('', venceHoje.length === 1 ? '1 conta vence hoje' : `${venceHoje.length} contas vencem hoje`, venceHoje)}
      ${alerta('', cfg.antecedencia === 1 ? 'Vence amanhã' : `Vence nos próximos ${cfg.antecedencia} dias`, breve)}
      ${semValor ? `<div class="alerta neutro"><strong>${contasN(semValor)} sem valor</strong><button type="button" data-acao="preencher">Preencher valores</button></div>` : ''}
      <section class="resumo">
        <div class="cabeca"><p class="nota">Estimativa ${periodo ? 'do período' : `para ${nomeMes(mes, false).toLowerCase()}`}</p>
          <button type="button" data-acao="periodo">Escolher período</button></div>
        <p class="total">${reais(r.total)}</p>
        ${semValorNoMes ? `<p class="nota">Ainda não inclui ${contasN(semValorNoMes)} sem valor.</p>` : ''}
        ${r.total ? `<progress max="${r.total}" value="${r.pago}" aria-label="Parte já paga"></progress>` : ''}
        <dl><div><dt>Falta pagar</dt><dd>${reais(r.falta)}</dd></div><div><dt>Já pago</dt><dd>${reais(r.pago)}</dd></div>
        <div><dt>Contas pagas</dt><dd>${r.quantasPagas} de ${r.quantas}</dd></div></dl>
      </section>
      ${grupo('Atrasadas de meses anteriores', anteriores)}
      ${grupo('Atrasadas', por('atrasada'))}
      ${grupo('Vencem hoje', por('hoje'))}
      ${grupo('A pagar', por('aberta'))}
      ${grupo('Pagas', por('paga'))}
      ${!r.quantas && !anteriores.length ? `<div class="vazio"><p>${contas.some((c) => !c.excluida) ? `Nenhuma conta ${periodo ? 'neste período' : 'neste mês'}.` : 'Cadastre a primeira conta para ver a estimativa do mês e os lembretes.'}</p><button type="button" class="primario" data-acao="nova">Nova conta</button></div>` : ''}
    </div>
    <aside><h3>Próximos meses</h3><ul class="proximos">${proximos.map((m) =>
      `<li><button type="button" data-acao="ir-mes" data-mes="${m}"><span>${nomeMes(m)}</span><b>${reais(R.resumo(contas, m, dia).total)}</b></button></li>`).join('')}</ul></aside></div>`;
  }

  const opcoes = (lista, atual) => lista.map(([v, t]) => `<option value="${v}"${v === String(atual) ? ' selected' : ''}>${t}</option>`).join('');

  function telaLista() {
    const f = filtros;
    return `<h2>Listagem</h2>
    <div class="filtros">
      <label class="busca">Buscar<input type="search" data-filtro="busca" value="${esc(f.busca)}" placeholder="Fornecedor ou produto"></label>
      <label>Mostrar<select data-filtro="modo">${opcoes([['vencimento', 'Cada vencimento'], ['compra', 'Cada compra']], f.modo)}</select></label>
      <label>Tipo<select data-filtro="tipo">${opcoes([['todos', 'Todos'], ['vista', 'À vista'], ['parcelada', 'Parceladas'], ['recorrente', 'Recorrentes']], f.tipo)}</select></label>
      ${f.modo === 'vencimento' ? `
      <label>Situação<select data-filtro="situacao">${opcoes([['todas', 'Todas'], ['abertas', 'Não pagas'], ['atrasada', 'Atrasadas'], ['paga', 'Pagas']], f.situacao)}</select></label>
      <div class="campo"><span id="rotulo-periodo">Período</span><button type="button" id="periodo-lista" data-acao="periodo-lista" aria-labelledby="rotulo-periodo periodo-lista">${f.periodo === 'tudo' ? 'Tudo' : f.periodo ? textoPeriodo(f.periodo) : 'Próximos 3 meses'}</button></div>` : ''}
    </div><div id="resultado">${resultado()}</div>`;
  }

  function resultado() {
    const f = filtros;
    const dia = R.hoje();
    const busca = f.busca.trim().toLocaleLowerCase('pt-BR');
    const tipoDe = (c) => (c.tipo === 'recorrente' ? 'recorrente' : c.parcelas > 1 ? 'parcelada' : 'vista');
    const alvo = contas.filter((c) => !c.excluida && (f.tipo === 'todos' || f.tipo === tipoDe(c))
      && `${c.fornecedor} ${c.produto}`.toLocaleLowerCase('pt-BR').includes(busca));
    const nada = '<p class="vazio">Nenhuma conta com esses filtros.</p>';

    if (f.modo === 'compra') {
      if (!alvo.length) return nada;
      const linhas = alvo.map((c) => {
        const rec = c.tipo === 'recorrente';
        const vs = R.vencimentos([c], '0000-01-01', rec ? R.somaDias(dia, 400) : '9999-12-31', dia);
        const abertas = vs.filter((v) => v.situacao !== 'paga');
        const prox = abertas[0];
        const v = prox || vs[vs.length - 1];
        return { data: prox ? prox.data : '9999', html: `<tr class="${prox ? prox.situacao : 'paga'}">
          <td>${prox ? dataBR(prox.data) : 'Quitada'}</td>
          <td>${v ? `<button type="button" class="link" data-acao="detalhe" data-id="${esc(c.id)}" data-i="${v.i}">${esc(c.fornecedor)}</button>` : esc(c.fornecedor)}</td>
          <td>${esc(produtoQtd(c))}</td>
          <td>${rec ? `Recorrente, ${FREQ[c.frequencia]}` : c.parcelas > 1 ? `${vs.length - abertas.length} de ${c.parcelas} pagas` : 'À vista'}</td>
          <td class="num">${rec ? valorTxt(c.valor) : valorTxt(R.soma(vs))}</td>
          <td class="num">${rec ? 'Sem total' : c.valor ? reais(R.soma(abertas)) : 'Sem valor'}</td></tr>` };
      }).sort((a, b) => a.data.localeCompare(b.data));
      return `<table><thead><tr><th>Próximo</th><th>Fornecedor</th><th>Produto</th><th>Pagamento</th><th class="num">Valor</th><th class="num">Falta pagar</th></tr></thead><tbody>${linhas.map((l) => l.html).join('')}</tbody></table>`;
    }

    const inicioMes = `${dia.slice(0, 7)}-01`;
    const tudo = f.periodo === 'tudo';
    const recorrentes = alvo.some((c) => c.tipo === 'recorrente');
    const fimEm = (n) => R.fimDoMes(R.somaMeses(inicioMes, n).slice(0, 7));
    let vs;
    if (tudo) {
      vs = R.vencimentos(alvo, '0000-01-01', fimEm(12), dia)
        .concat(R.vencimentos(alvo.filter((c) => c.tipo !== 'recorrente'), R.somaDias(fimEm(12), 1), '9999-12-31', dia));
    } else if (f.periodo) {
      vs = R.vencimentos(alvo, f.periodo.de, f.periodo.ate, dia);
    } else {
      // Sem datas escolhidas, a conta atrasada de meses anteriores também aparece, para não ficar esquecida.
      vs = R.vencimentos(alvo, '0000-01-01', fimEm(3), dia).filter((v) => v.data >= inicioMes || v.situacao === 'atrasada');
    }
    if (f.situacao !== 'todas') vs = vs.filter((v) => (f.situacao === 'abertas' ? v.situacao !== 'paga' : v.situacao === f.situacao));
    if (!vs.length) return nada;
    return `<table><thead><tr><th>Vencimento</th><th>Fornecedor</th><th>Produto</th><th>Parcela</th><th class="num">Valor</th><th>Situação</th></tr></thead>
      <tbody>${vs.map((v) => `<tr class="${v.situacao}"><td>${dataBR(v.data)}</td>
        <td><button type="button" class="link" data-acao="detalhe" data-id="${esc(v.id)}" data-i="${v.i}">${esc(v.conta.fornecedor)}</button></td>
        <td>${esc(produtoQtd(v.conta))}</td><td>${v.parcela}</td><td class="num">${valorTxt(v.valor)}</td><td><span class="sit">${SIT[v.situacao]}</span></td></tr>`).join('')}</tbody>
      <tfoot><tr><td colspan="4">Total de ${vs.length} ${vs.length === 1 ? 'vencimento' : 'vencimentos'}</td><td class="num">${reais(R.soma(vs))}</td></tr></tfoot></table>
      ${tudo && recorrentes ? '<p class="nota">As contas recorrentes aparecem até 12 meses à frente.</p>' : ''}`;
  }

  // Produtos comprados sem data fixa: cada compra é lançada quando acontece.
  function telaProdutos() {
    return `<div class="cabeca"><h2>Produtos</h2><button type="button" data-acao="novo-produto">Novo produto</button></div>
      <p class="nota intro">Para o que você compra várias vezes, sem dia certo. Toque em “Lançar compra” a cada compra e informe o valor.</p>
      <label class="busca">Buscar<input type="search" id="busca-produto" value="${esc(buscaProduto)}" placeholder="Produto ou fornecedor"></label>
      <div id="lista-produtos">${listaProdutos()}</div>`;
  }

  function listaProdutos() {
    const norm = (t) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const mesAtual = R.hoje().slice(0, 7);
    const ativos = produtos.filter((p) => !p.excluida);
    const lista = ativos.filter((p) => norm(`${p.nome} ${p.fornecedor}`).includes(norm(buscaProduto.trim())))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    if (!lista.length) return `<p class="vazio">${ativos.length ? 'Nenhum produto com essa busca.' : 'Nenhum produto cadastrado ainda.'}</p>`;
    const compras = new Map();
    for (const c of contas) {
      if (c.excluida || c.inicio.slice(0, 7) !== mesAtual) continue;
      const k = norm(c.produto);
      const x = compras.get(k) || { n: 0, total: 0 };
      compras.set(k, { n: x.n + 1, total: x.total + R.soma(R.vencimentos([c], c.inicio, c.tipo === 'recorrente' ? c.inicio : '9999-12-31')) });
    }
    return `<ul class="itens produtos">${lista.map((p) => {
      const x = compras.get(norm(p.nome));
      return `<li class="folha produto"><button type="button" class="corpo" data-acao="editar-produto" data-id="${esc(p.id)}" aria-label="Editar ${esc(p.nome)}">
        <strong>${esc(p.nome)}</strong><span class="det">${esc(p.fornecedor)}${x ? ` · ${x.n} ${x.n === 1 ? 'compra' : 'compras'} neste mês${x.total ? `, ${reais(x.total)}` : ''}` : ''}</span></button>
        <button type="button" class="pagar" data-acao="comprar" data-id="${esc(p.id)}" aria-label="Lançar compra: ${esc(p.nome)}">Lançar compra</button></li>`;
    }).join('')}</ul>`;
  }

  function abrirProduto(p) {
    aberto = { produto: p ? p.id : null };
    $('#detalhe-corpo').innerHTML = `<h2 id="det-titulo">${p ? 'Editar produto' : 'Novo produto'}</h2>
      <form id="form-produto" class="campos" novalidate>
        <label>Produto<input name="nome" maxlength="120" autocomplete="off" value="${p ? esc(p.nome) : ''}"></label>
        <label>Fornecedor<input name="fornecedor" maxlength="80" autocomplete="off" list="fornecedores" value="${p ? esc(p.fornecedor) : ''}"></label>
        <p class="nota">Se compra de mais de um fornecedor, separe com barra. Exemplo: Loja A/Loja B.</p>
        <p class="erro" role="alert" id="produto-erro"></p>
        <div class="acoes">${p ? '<button type="button" class="perigo" data-acao="excluir-produto">Excluir</button>' : ''}
          <button type="button" data-acao="fechar">Cancelar</button><button type="submit" class="primario">Salvar produto</button></div>
      </form>`;
    preencherSugestoes();
    $('#detalhe').showModal();
  }

  function salvarProduto(f) {
    const nome = f.nome.value.trim();
    const fornecedor = f.fornecedor.value.trim();
    if (!nome || !fornecedor) { $('#produto-erro').textContent = `Informe o ${nome ? 'fornecedor' : 'produto'}.`; (nome ? f.fornecedor : f.nome).focus(); return; }
    const novo = { id: aberto.produto || novoId(), nome, fornecedor, alterada: Date.now() };
    $('#detalhe').close();
    mudarProdutos([...produtos.filter((p) => p.id !== novo.id), novo]);
    avisar('Produto salvo.');
  }

  function telaAjustes() {
    const perm = 'Notification' in window ? Notification.permission : 'sem';
    const textoPerm = {
      granted: 'As notificações estão ativadas neste aparelho.',
      denied: 'As notificações estão bloqueadas. Libere nas configurações do navegador para este site.',
      default: 'Ative para receber um aviso quando houver conta vencendo.',
      sem: 'Este navegador não mostra notificações. No iPhone, primeiro adicione o app à Tela de Início.',
    }[perm];
    return `<h2>Ajustes</h2>
    <section class="bloco"><h3>Lembretes</h3>
      <p>${textoPerm}</p>
      ${perm === 'default' ? '<div class="acoes"><button type="button" class="primario" data-acao="notificar">Ativar notificações</button></div>' : ''}
      <label>Avisar também antes do vencimento<select id="antecedencia">${opcoes([['0', 'Só no dia'], ['1', '1 dia antes'], ['3', '3 dias antes'], ['7', '7 dias antes']], cfg.antecedencia)}</select></label>
      <p class="nota">A notificação aparece quando o app é aberto ou está aberto. Para ser avisado com ele fechado, coloque os vencimentos na agenda do celular ou use o lembrete por e-mail explicado no README do GitHub.</p>
      <div class="acoes"><button type="button" data-acao="agenda">Baixar vencimentos para a agenda</button></div>
    </section>
    <section class="bloco"><h3>Mesmos dados no celular e no computador</h3>
      ${cfg.sync ? `<p>Ligado ao repositório ${esc(cfg.sync.repo)}.</p><p class="nota" id="estado-sync">${esc(estadoSync)}</p>
        <div class="acoes"><button type="button" class="primario" data-acao="sincronizar">Sincronizar agora</button><button type="button" data-acao="desligar-sync">Desligar neste aparelho</button></div>
        <h4>Dar acesso a outra pessoa ou aparelho</h4>
        <p>Envie o link. Quem abrir toca em um botão e já vê as mesmas contas.</p>
        <p class="nota">Quem tiver o link pode ver, mudar e apagar tudo. Envie só para pessoas de confiança e não publique em grupos. Para cancelar o acesso, apague a chave no GitHub.</p>
        <div class="acoes"><button type="button" class="primario" data-acao="copiar-link">Copiar link de acesso</button>${navigator.share ? '<button type="button" data-acao="enviar-link">Enviar link</button>' : ''}</div>`
      : `<p>Sem isso, cada aparelho guarda as próprias contas. Os passos 1 e 2 são feitos uma vez só; o 3, em cada aparelho.</p>
        <ol><li><a href="https://github.com/new?name=contas-dados&visibility=private" target="_blank" rel="noopener">Crie um repositório privado</a> chamado contas-dados.</li>
        <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Crie uma chave de acesso</a>: em “Only select repositories” escolha só contas-dados e, em permissões, “Contents” com “Read and write”.</li>
        <li>Cole os dois dados aqui.</li></ol>
        <p>Recebeu um link de acesso? Cole o link no primeiro campo e deixe o segundo em branco.</p>
        <form id="form-sync" class="campos"><label>Repositório privado ou link de acesso<input name="repo" placeholder="seu-usuario/contas-dados" autocomplete="off" autocapitalize="none" spellcheck="false"></label>
        <label>Chave de acesso<input name="chave" type="password" autocomplete="off"></label>
        <p class="erro" role="alert" id="sync-erro"></p>
        <div class="acoes"><button type="submit" class="primario">Ligar sincronização</button></div></form>`}
    </section>
    <section class="bloco"><h3>Cópia de segurança</h3>
      <p class="nota">Baixe um arquivo com todas as contas e produtos. Ao restaurar, elas são somadas às que já estão aqui.</p>
      <div class="acoes"><button type="button" data-acao="exportar">Baixar cópia</button><button type="button" data-acao="importar">Restaurar cópia</button></div>
      <input type="file" id="arquivo" accept=".json,application/json" hidden>
    </section>`;
  }

  function desenhar() {
    $('#tela').innerHTML = { mes: telaMes, lista: telaLista, produtos: telaProdutos, ajustes: telaAjustes }[tela]();
    document.querySelectorAll('[data-tela]').forEach((b) => (b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  }

  // Não redesenha por trás de quem está digitando.
  const desenharSePuder = () => { if (!document.activeElement?.closest('#tela input, #tela select')) desenhar(); };

  // ---------- Avisos na tela ----------
  let relogio;
  function avisar(texto, desfazer) {
    const a = $('#aviso');
    a.textContent = texto;
    if (desfazer) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'link'; b.textContent = 'Desfazer';
      b.onclick = () => { a.hidden = true; desfazer(); };
      a.append(b);
    }
    a.hidden = false;
    clearTimeout(relogio);
    relogio = setTimeout(() => { a.hidden = true; }, 7000);
  }

  // ---------- Formulário ----------
  const form = $('#form');
  const campo = (n) => form.elements[n];

  const novoId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  const partesFornecedor = (t) => t.split('/').map((x) => x.trim()).filter(Boolean);

  function preencherSugestoes() {
    const lista = (nomes) => [...new Set(nomes)].sort((a, b) => a.localeCompare(b, 'pt-BR')).map((n) => `<option value="${esc(n)}">`).join('');
    const ativos = produtos.filter((p) => !p.excluida);
    $('#fornecedores').innerHTML = lista([...contas.filter((c) => !c.excluida).map((c) => c.fornecedor), ...ativos.flatMap((p) => partesFornecedor(p.fornecedor))]);
    $('#produtos').innerHTML = lista(ativos.map((p) => p.nome));
  }

  // Preenche o fornecedor do produto; se houver mais de um, mostra os botões para escolher.
  function usarProduto(p) {
    const fs = partesFornecedor(p.fornecedor);
    if (!campo('fornecedor').value.trim()) campo('fornecedor').value = fs[0] || p.fornecedor;
    $('#opcoes-fornecedor').innerHTML = fs.length > 1 ? fs.map((n) => `<button type="button" data-acao="usar-fornecedor" data-nome="${esc(n)}">${esc(n)}</button>`).join('') : '';
  }

  function abrirForm(c, produto) {
    editando = c || null;
    form.reset();
    $('#form-erro').textContent = '';
    $('#form-titulo').textContent = c ? 'Editar conta' : 'Nova conta';
    campo('inicio').value = R.hoje();
    if (c) {
      for (const n of ['fornecedor', 'produto', 'tipo', 'inicio']) campo(n).value = c[n];
      campo('valor').value = emCampo(c.quantidade ? c.unitario : c.valor);
      campo('quantidade').value = c.quantidade ? String(c.quantidade).replace('.', ',') : '1';
      if (c.tipo === 'recorrente') { campo('frequencia').value = c.frequencia; campo('fim').value = c.fim || ''; }
      else { campo('parcelas').value = c.parcelas; campo('valorPor').value = c.valorPor; }
    }
    preencherSugestoes();
    $('#opcoes-fornecedor').innerHTML = '';
    if (produto) { campo('produto').value = produto.nome; usarProduto(produto); $('#form-titulo').textContent = 'Lançar compra'; }
    ajustarForm();
    $('#form-dialogo').showModal();
    if (produto) campo('valor').focus();
  }

  function lerForm() {
    const tipo = campo('tipo').value;
    const informado = campo('valor').value.trim() ? R.lerValor(campo('valor').value) : 0;
    const quantidade = R.lerQuantidade(campo('quantidade').value.trim() || '1');
    const d = { fornecedor: campo('fornecedor').value.trim(), produto: campo('produto').value.trim(), tipo, valor: informado, inicio: campo('inicio').value };
    if (quantidade !== 1) Object.assign(d, { quantidade, unitario: informado, valor: informado && quantidade ? Math.round(informado * quantidade) : informado });
    if (tipo === 'recorrente') return { ...d, frequencia: campo('frequencia').value, fim: campo('fim').value || null };
    const parcelas = Number(campo('parcelas').value);
    return { ...d, parcelas, valorPor: parcelas > 1 && quantidade === 1 ? campo('valorPor').value : 'total' };
  }

  function ajustarForm() {
    const d = lerForm();
    const varias = d.tipo === 'parcelada' && d.parcelas > 1;
    form.querySelectorAll('[data-so]').forEach((e) => { e.hidden = e.dataset.so !== d.tipo; });
    form.querySelectorAll('[data-varias]').forEach((e) => { e.hidden = !varias || ('novo' in e.dataset && !!editando) || ('semQuantidade' in e.dataset && !!d.quantidade); });
    $('#rotulo-valor').textContent = 'quantidade' in d ? 'Valor de cada (R$)' : 'Valor (R$)';
    $('#total-compra').textContent = d.quantidade && d.valor ? `${textoQtd(d)} = ${reais(d.valor)}` : '';
    $('#rotulo-data').textContent = varias || d.tipo === 'recorrente' ? 'Primeiro pagamento' : 'Data de pagamento';
    let t = '';
    if (varias && d.valor && Number.isInteger(d.parcelas) && d.parcelas <= 420 && d.inicio) {
      const vs = Array.from({ length: d.parcelas }, (_, i) => R.valorBase(d, i));
      t = `${d.parcelas} parcelas de ${reais(vs[vs.length - 1])}, total de ${reais(vs.reduce((a, b) => a + b, 0))}. Última em ${dataBR(R.vencimento(d, d.parcelas - 1))}.`;
      if (vs[0] !== vs[vs.length - 1]) t = t.replace(', total', ' (as primeiras têm 1 centavo a mais), total');
    } else if (d.tipo === 'recorrente' && d.valor) t = `${reais(d.valor)} ${FREQ[d.frequencia]}. Se a conta variar, você ajusta o valor de cada mês depois.`;
    $('#previa').textContent = t;
  }
  form.addEventListener('input', ajustarForm);
  campo('produto').addEventListener('change', () => {
    const p = produtos.find((x) => !x.excluida && x.nome.toLowerCase() === campo('produto').value.trim().toLowerCase());
    if (p) usarProduto(p); else $('#opcoes-fornecedor').innerHTML = '';
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const d = lerForm();
    const ja = !editando && d.parcelas > 1 ? Number(campo('jaPagas').value || 0) : 0;
    const erro = (n, t) => { $('#form-erro').textContent = t; campo(n).focus(); };
    if (!d.fornecedor) return erro('fornecedor', 'Informe o fornecedor.');
    if (d.valor === null) return erro('valor', 'Informe um valor maior que zero, como 150,00, ou deixe em branco.');
    if (d.quantidade === null) return erro('quantidade', 'Informe uma quantidade maior que zero, como 3 ou 2,5.');
    if (d.unitario && !d.valor) return erro('valor', 'O total ficou menor que um centavo. Confira o valor e a quantidade.');
    if (d.tipo === 'parcelada' && !(Number.isInteger(d.parcelas) && d.parcelas >= 1 && d.parcelas <= 420)) return erro('parcelas', 'O número de vezes deve ser de 1 a 420.');
    if (d.tipo === 'parcelada' && d.valorPor === 'total' && d.valor && d.valor < d.parcelas) return erro('valor', 'O valor é pequeno demais para tantas parcelas.');
    if (!d.inicio) return erro('inicio', 'Informe a data de pagamento.');
    if (d.fim && d.fim < d.inicio) return erro('fim', 'A data final deve ser depois do primeiro pagamento.');
    if (!(Number.isInteger(ja) && ja >= 0 && ja <= d.parcelas) && ja !== 0) return erro('jaPagas', `As parcelas já pagas devem ser de 0 a ${d.parcelas}.`);

    const agora = Date.now();
    if (editando) {
      const { id } = editando;
      // Mantém os pagamentos já marcados, que ficam ligados ao número da parcela.
      trocar(id, (c) => {
        const ocorrencias = { ...c.ocorrencias };
        // Em pagamento único, corrigir o valor da conta corrige também o pagamento.
        if (d.parcelas === 1 && c.parcelas === 1 && d.valor !== c.valor && ocorrencias[0]) {
          ocorrencias[0] = { ...ocorrencias[0], ajuste: null, valorPago: ocorrencias[0].pago && d.valor ? d.valor : null, t: agora };
        }
        return { id, ...d, criada: c.criada, ocorrencias, alterada: agora };
      });
    } else {
      const ocorrencias = {};
      for (let i = 0; i < ja; i++) ocorrencias[i] = { pago: true, pagoEm: R.vencimento(d, i), valorPago: R.valorBase(d, i), t: agora };
      mudarContas([...contas, { id: novoId(), ...d, criada: agora, ocorrencias, alterada: agora }]);
    }
    $('#form-dialogo').close();
    avisar(editando ? 'Conta atualizada.' : 'Conta salva.');
  });

  // ---------- Detalhe ----------
  let aberto = null;
  function acharVenc(id, i) {
    const c = contas.find((x) => x.id === id && !x.excluida);
    if (!c) return null;
    const d = R.vencimento(c, i);
    return R.vencimentos([c], d, d).find((v) => v.i === i) || null;
  }

  function abrirDetalhe(id, i) {
    const v = acharVenc(id, i);
    if (!v) return;
    aberto = { id, i };
    const c = v.conta;
    const paga = v.situacao === 'paga';
    const total = c.tipo === 'recorrente' ? null : R.vencimentos([c], '0000-01-01', '9999-12-31');
    $('#detalhe-corpo').innerHTML = `
      <div><h2 id="det-titulo">${esc(c.fornecedor)}</h2>${produtoQtd(c) ? `<p class="nota">${esc(produtoQtd(c))}</p>` : ''}</div>
      <dl class="dupla">
        <div><dt>Vencimento</dt><dd>${dataBR(v.data)}</dd></div>
        <div class="${v.situacao}"><dt>Situação</dt><dd class="sit">${SIT[v.situacao]}${paga && v.pagoEm ? ` em ${dataBR(v.pagoEm)}` : ''}</dd></div>
        <div><dt>Parcela</dt><dd>${v.parcela}</dd></div>
        <div><dt>${total ? 'Total da compra' : 'Repete'}</dt><dd>${total ? valorTxt(R.soma(total)) : FREQ[c.frequencia]}</dd></div>
      </dl>
      ${paga ? `<dl><dt>Valor pago</dt><dd>${reais(v.valor)}</dd></dl>`
      : `<label>${c.valor ? 'Valor deste vencimento' : c.quantidade ? `Valor de cada um, quantidade ${numero(c.quantidade)}` : 'Valor de cada pagamento'} (R$)<input id="det-valor" inputmode="decimal" autocomplete="off" value="${emCampo(v.valor)}"></label>
         <p class="nota">${!c.valor && c.quantidade ? 'O app multiplica pela quantidade.' : c.valor || c.parcelas === 1 ? 'Mudar aqui altera só este vencimento.' : 'Vale para todos os vencimentos desta conta. Depois você pode mudar só um deles.'}</p>`}
      <p class="erro" role="alert" id="det-erro"></p>
      ${paga ? '<button type="button" data-acao="det-reabrir">Desfazer pagamento</button>'
      : `<button type="button" class="primario" data-acao="det-pagar">Marcar como paga</button>
         <a href="${esc(linkAgenda(v))}" target="_blank" rel="noopener">Criar lembrete no Google Agenda</a>`}
      <div class="acoes"><button type="button" class="perigo" data-acao="excluir">Excluir conta</button>
        <button type="button" data-acao="editar">Editar conta</button>
        <button type="button" data-acao="${paga ? 'fechar' : 'det-salvar'}">${paga ? 'Fechar' : 'Salvar e fechar'}</button></div>`;
    $('#detalhe').showModal();
  }

  // Calendário para escolher o período: o primeiro toque marca o início; o segundo, o fim.
  let cal = null;
  // Serve à estimativa (tela Mês) e à Listagem.
  function abrirPeriodo(lista) {
    const p = lista ? filtros.periodo : periodo;
    cal = { lista, de: p?.de || null, ate: p?.ate || null, mes: p?.de ? p.de.slice(0, 7) : lista ? R.hoje().slice(0, 7) : mes };
    desenharCalendario();
    $('#detalhe').showModal();
  }

  function desenharCalendario(foco) {
    const dia = R.hoje();
    const primeiro = `${cal.mes}-01`;
    const ate = cal.ate || cal.de;
    const porDia = new Map(R.doMes(contas, cal.mes, dia).map((v) => [v.data, true]));
    let dias = '<span></span>'.repeat(utc(primeiro).getUTCDay());
    for (let d = primeiro; d <= R.fimDoMes(cal.mes); d = R.somaDias(d, 1)) {
      const dentro = cal.de && d >= cal.de && d <= ate;
      const classe = [dentro && 'dentro', (d === cal.de || (cal.de && d === ate)) && 'ponta', d === dia && 'dia-hoje', porDia.has(d) && 'tem'].filter(Boolean).join(' ');
      dias += `<button type="button" class="${classe}" data-acao="cal-dia" data-d="${d}" aria-pressed="${!!dentro}" aria-label="${dataBR(d)}${porDia.has(d) ? ', tem conta' : ''}">${Number(d.slice(8))}</button>`;
    }
    const r = cal.de && R.resumoEntre(contas, cal.de, ate, dia);
    $('#detalhe-corpo').innerHTML = `<h2 id="det-titulo">Escolher período</h2>
      <div class="atalhos"><button type="button" data-acao="cal-atalho" data-n="6">7 dias</button><button type="button" data-acao="cal-atalho" data-n="14">15 dias</button><button type="button" data-acao="cal-atalho" data-n="29">30 dias</button><button type="button" data-acao="cal-este-mes">Este mês</button>${cal.lista ? '<button type="button" data-acao="cal-tudo">Tudo</button>' : ''}</div>
      <div class="navmes"><button type="button" data-acao="cal-mes" data-n="-1" aria-label="Mês anterior">‹</button><h3>${nomeMes(cal.mes)}</h3><button type="button" data-acao="cal-mes" data-n="1" aria-label="Próximo mês">›</button></div>
      <div class="calendario">${['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'].map((n) => `<small>${n}</small>`).join('')}${dias}</div>
      <p aria-live="polite">${!cal.de ? 'Toque no primeiro dia do período.' : `<strong>${textoPeriodo({ de: cal.de, ate })}: ${reais(r.total)}</strong><br><span class="nota">${cal.ate ? `${contasN(r.quantas)} no período.` : 'Agora toque no último dia.'}</span>`}</p>
      <div class="acoes"><button type="button" data-acao="fechar">Cancelar</button><button type="button" class="primario" data-acao="cal-usar"${cal.de ? '' : ' disabled'}>${cal.lista ? 'Ver listagem' : 'Ver estimativa'}</button></div>`;
    if (foco) $(foco, $('#detalhe-corpo'))?.focus();
  }

  // Preenche de uma vez as contas cadastradas sem valor.
  function abrirPreencher() {
    const lista = contas.filter(faltaValor).sort((a, b) => a.inicio.localeCompare(b.inicio));
    $('#detalhe-corpo').innerHTML = `<h2 id="det-titulo">Preencher valores</h2>
      <p class="nota">Digite o valor de cada pagamento. O que ficar em branco continua sem valor.</p>
      <form id="preencher" class="campos" novalidate>
        ${lista.map((c) => `<label class="linha"><span><b>${esc(c.fornecedor)}</b>${c.produto ? ` ${esc(c.produto)}` : ''}<br>${c.quantidade ? `Valor de cada um, quantidade ${numero(c.quantidade)}. ` : ''}${c.tipo === 'recorrente' ? `Recorrente, ${FREQ[c.frequencia]}` : c.parcelas > 1 ? `${c.parcelas} parcelas` : 'À vista'}, a partir de ${dataBR(c.inicio)}</span>
          <input data-id="${esc(c.id)}" inputmode="decimal" autocomplete="off" placeholder="0,00"></label>`).join('')}
        <p class="erro" role="alert" id="preencher-erro"></p>
        <div class="acoes"><button type="button" data-acao="fechar">Cancelar</button><button type="submit" class="primario">Salvar valores</button></div>
      </form>`;
    $('#detalhe').showModal();
  }

  function salvarValores() {
    const novos = new Map();
    for (const e of document.querySelectorAll('#preencher input')) {
      if (!e.value.trim()) continue;
      const n = R.lerValor(e.value);
      if (!n) { $('#preencher-erro').textContent = `Confira o valor “${e.value}”. Use o formato 150,00.`; e.focus(); return; }
      novos.set(e.dataset.id, n);
    }
    $('#detalhe').close();
    if (!novos.size) return;
    mudarContas(contas.map((c) => (novos.has(c.id) ? comValor(c, novos.get(c.id)) : c)));
    avisar(`${novos.size === 1 ? '1 valor salvo' : `${novos.size} valores salvos`}.`);
  }
  $('#detalhe').addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'form-produto') salvarProduto(e.target.elements); else salvarValores(); });

  // Devolve o ajuste digitado (null = valor normal) ou undefined se for inválido.
  function ajusteDigitado() {
    const n = R.lerValor($('#det-valor').value);
    if (!n) { $('#det-erro').textContent = 'Informe um valor maior que zero, como 150,00.'; $('#det-valor').focus(); return undefined; }
    const c = contas.find((x) => x.id === aberto.id);
    if (!c.valor) { trocar(c.id, (x) => comValor(x, n)); return null; }
    return n === R.valorBase(c, aberto.i) ? null : n;
  }

  function guardarAjuste(ajuste) {
    const antes = contas.find((c) => c.id === aberto.id).ocorrencias?.[aberto.i]?.ajuste ?? null;
    if (ajuste !== antes) mudarParcela(aberto.id, aberto.i, { ajuste });
  }

  // O botão da conta mostra a situação; ao clicar, sempre pergunta antes de mudar.
  let aConfirmar = null;
  function pedirMudanca(id, i) {
    const v = acharVenc(id, i);
    if (!v) return;
    if (!v.valor && v.situacao !== 'paga') { abrirDetalhe(id, i); $('#det-erro').textContent = 'Informe o valor antes de marcar como paga.'; $('#det-valor').focus(); return; }
    aConfirmar = { id, i };
    const paga = v.situacao === 'paga';
    $('#confirma-corpo').innerHTML = `<h2 id="confirma-titulo">${paga ? 'Voltar para A PAGAR?' : 'Confirma o pagamento?'}</h2>
      <p><strong>${esc(v.conta.fornecedor)}</strong><br>${produtoQtd(v.conta) ? `${esc(produtoQtd(v.conta))} · ` : ''}${v.parcela}<br>Vencimento em ${dataBR(v.data)}</p>
      <p class="valor">${reais(v.valor)}</p>
      <div class="acoes"><button type="button" data-acao="fechar" autofocus>${paga ? 'Não, está paga' : 'Ainda não paguei'}</button>
        <button type="button" class="primario" data-acao="confirmar-mudanca" disabled>${paga ? 'Sim, voltar' : 'Sim, já paguei'}</button></div>`;
    $('#confirma').showModal();
    // Um clique duplo no botão da lista não pode confirmar sem querer.
    setTimeout(() => { const b = $('[data-acao="confirmar-mudanca"]'); if (b) b.disabled = false; }, 500);
  }

  function pagar({ id, i }) {
    const v = acharVenc(id, i);
    if (!v) return;
    mudarParcela(id, i, { pago: true, pagoEm: R.hoje(), valorPago: v.valor });
    avisar(`${v.conta.fornecedor} marcada como paga.`, () => reabrir(id, i));
  }
  const reabrir = (id, i) => mudarParcela(id, i, { pago: false, pagoEm: null, valorPago: null });

  // ---------- Lembretes ----------
  const textoVenc = (v) => `${v.conta.fornecedor}: ${v.valor ? reais(v.valor) : 'valor a definir'}`;
  const detalheVenc = (v) => (v.conta.produto ? `${v.conta.produto} (${v.parcela})` : v.parcela);

  function linkAgenda(v) {
    const p = new URLSearchParams({
      action: 'TEMPLATE', text: `Pagar ${textoVenc(v)}`,
      dates: `${v.data.replaceAll('-', '')}/${R.somaDias(v.data, 1).replaceAll('-', '')}`,
      details: detalheVenc(v),
    });
    return `https://calendar.google.com/calendar/render?${p}`;
  }

  function arquivoAgenda() {
    const dia = R.hoje();
    const vs = R.vencimentos(contas, dia, R.somaMeses(dia, 12), dia).filter((v) => v.situacao !== 'paga');
    if (!vs.length) return avisar('Não há vencimentos em aberto nos próximos 12 meses.');
    const t = (s) => s.replace(/\\/g, '\\\\').replace(/[,;]/g, '\\$&').replace(/\r?\n/g, ' ');
    const dobrar = (l) => { // O formato limita cada linha a 75 bytes.
      const cod = new TextEncoder(); let saida = '', tam = 0;
      for (const ch of l) {
        const n = cod.encode(ch).length;
        if (tam + n > 74) { saida += '\r\n '; tam = 1; }
        saida += ch; tam += n;
      }
      return saida;
    };
    const carimbo = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
    const linhas = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Contas a pagar//PT-BR', 'CALSCALE:GREGORIAN'];
    for (const v of vs) {
      linhas.push('BEGIN:VEVENT', `UID:${v.id}-${v.i}@contas-a-pagar`, `DTSTAMP:${carimbo}`,
        `DTSTART;VALUE=DATE:${v.data.replaceAll('-', '')}`, `DTEND;VALUE=DATE:${R.somaDias(v.data, 1).replaceAll('-', '')}`,
        `SUMMARY:${t(`Pagar ${textoVenc(v)}`)}`, `DESCRIPTION:${t(detalheVenc(v))}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:Conta vence hoje', 'TRIGGER:PT9H', 'END:VALARM', 'END:VEVENT');
    }
    baixar('vencimentos.ics', `${linhas.concat('END:VCALENDAR').map(dobrar).join('\r\n')}\r\n`, 'text/calendar');
  }

  // Uma notificação por dia em cada aparelho.
  async function lembrar() {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const dia = R.hoje();
    if (ler('ultimo-lembrete', '') === dia) return;
    const vs = [...R.atrasadas(contas, dia), ...R.vencimentos(contas, dia, R.somaDias(dia, cfg.antecedencia), dia).filter((v) => v.situacao !== 'paga')];
    if (!vs.length) return;
    gravar('ultimo-lembrete', dia);
    const quando = (v) => (v.situacao === 'atrasada' ? 'atrasada' : v.situacao === 'hoje' ? 'vence hoje' : `vence em ${dataBR(v.data).slice(0, 5)}`);
    const corpo = vs.slice(0, 4).map((v) => `${textoVenc(v)} (${quando(v)})`).join('\n') + (vs.length > 4 ? `\ne mais ${vs.length - 4}` : '');
    const op = { body: corpo, icon: 'icon-192.png', tag: 'contas' };
    const titulo = `${contasN(vs.length)} para pagar`;
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) await reg.showNotification(titulo, op); else new Notification(titulo, op);
    } catch { /* A tela inicial já mostra os mesmos avisos. */ }
  }

  // ---------- Sincronização ----------
  const avisosDe = (cs) => {
    const dia = R.hoje();
    return R.vencimentos(cs, '0000-01-01', R.somaDias(dia, 400), dia).filter((v) => v.situacao !== 'paga')
      .map((v) => ({ data: v.data, fornecedor: v.conta.fornecedor, produto: v.conta.produto, parcela: v.parcela, valor: v.valor }));
  };
  let espera, rodando = false, denovo = false, ultimoErro = '';
  function agendarSync() { if (cfg.sync) { clearTimeout(espera); espera = setTimeout(sincronizar, 700); } }

  async function sincronizar(manual) {
    if (!cfg.sync) return;
    if (rodando) { denovo = true; return; }
    rodando = true;
    const usado = cfg.sync;
    mostrarSync('Sincronizando…');
    try {
      const juntas = await Sync.sincronizar(usado, () => ({ contas, produtos }), avisosDe);
      if (cfg.sync === usado) {
        const finais = { contas: R.juntar(juntas.contas, contas), produtos: R.juntar(juntas.produtos, produtos) };
        if (JSON.stringify(finais) !== JSON.stringify({ contas, produtos })) {
          ({ contas, produtos } = finais);
          gravar('contas', contas); gravar('produtos', produtos);
          desenharSePuder();
        }
        mostrarSync(`Última sincronização às ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}.`);
        ultimoErro = '';
        if (manual === true) avisar('Tudo sincronizado.');
      }
    } catch (e) {
      mostrarSync(e.message);
      if (manual === true || (!/Sem conexão/.test(e.message) && e.message !== ultimoErro)) avisar(e.message);
      ultimoErro = e.message;
    }
    rodando = false;
    if (denovo) { denovo = false; agendarSync(); }
  }
  function mostrarSync(t) { estadoSync = t; const e = $('#estado-sync'); if (e) e.textContent = t; }

  const REPO = /^[\w.-]+\/[\w.-]+$/;

  async function ativarSync(novo) {
    await Sync.verificar(novo);
    cfg.sync = novo;
    gravar('ajustes', cfg);
    desenhar();
    await sincronizar(true);
  }

  async function ligarSync(f) {
    const texto = f.repo.value.trim();
    const novo = lerLink(texto) || { repo: texto.replace(/^https:\/\/github\.com\//, '').replace(/(\.git)?\/?$/, ''), chave: f.chave.value.trim() };
    const erro = $('#sync-erro');
    if (!REPO.test(novo.repo)) { erro.textContent = 'Escreva no formato seu-usuario/contas-dados.'; return; }
    if (!novo.chave) { erro.textContent = 'Cole a chave de acesso.'; return; }
    const botao = $('#form-sync button');
    botao.disabled = true; erro.textContent = '';
    try { await ativarSync(novo); } catch (e) { erro.textContent = e.message; botao.disabled = false; }
  }

  // ---------- Link de acesso ----------
  // Os dados vão depois do "#", parte do endereço que o navegador não envia ao servidor.
  const MARCA = '#acesso=';
  function linkAcesso() {
    const { repo, chave } = cfg.sync;
    // A chave clássica (ghp_) abriria todos os repositórios da pessoa.
    if (!chave.startsWith('github_pat_')) {
      avisar('Esta chave pode dar acesso a mais do que as contas. Crie uma do tipo “Fine-grained”, só para o repositório dos dados, e ligue de novo.');
      return null;
    }
    const dados = btoa(`${repo}|${chave}`).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return `${location.origin}${location.pathname}${MARCA}${dados}`;
  }

  function lerLink(texto) {
    const i = texto.indexOf(MARCA);
    if (i < 0) return null;
    try {
      const [repo, chave] = atob(texto.slice(i + MARCA.length).trim().replace(/-/g, '+').replace(/_/g, '/')).split('|');
      return REPO.test(repo) && /^\w+$/.test(chave) ? { repo, chave } : null;
    } catch { return null; }
  }

  let convite = null;
  function receberLink() {
    if (!location.hash.startsWith(MARCA)) return;
    convite = lerLink(location.hash);
    history.replaceState(null, '', location.pathname + location.search); // Tira a chave da barra de endereço.
    if (!convite) { avisar('Este link de acesso está incompleto. Peça para enviarem de novo.'); return; }
    if (cfg.sync?.repo === convite.repo && cfg.sync.chave === convite.chave) { avisar('Este aparelho já está ligado a estas contas.'); return; }
    const minhas = contas.filter((c) => !c.excluida).length;
    // Pergunta sempre: um link de outra pessoa não pode levar as contas deste aparelho sem aviso.
    $('#confirma-corpo').innerHTML = `<h2 id="confirma-titulo">Abrir as contas compartilhadas?</h2>
      <p>Você vai ver e editar as contas de <strong>${esc(convite.repo.split('/')[0])}</strong> (${esc(convite.repo)}).</p>
      ${minhas ? `<p>${minhas === 1 ? 'A conta que já está neste aparelho será somada' : `As ${minhas} contas que já estão neste aparelho serão somadas`} às compartilhadas, e todos com acesso vão ver.</p>` : ''}
      ${cfg.sync && cfg.sync.repo !== convite.repo ? `<p>Este aparelho deixa de sincronizar com ${esc(cfg.sync.repo)}.</p>` : ''}
      <p class="erro" role="alert" id="convite-erro"></p>
      <div class="acoes"><button type="button" data-acao="fechar">Agora não</button>
        <button type="button" class="primario" data-acao="aceitar-convite" autofocus>Abrir as contas</button></div>`;
    if ($('#confirma').open) $('#confirma').close();
    $('#confirma').showModal();
  }

  // ---------- Arquivos ----------
  function baixar(nome, texto, tipo) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([texto], { type: tipo }));
    a.download = nome; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  async function restaurar(arq) {
    try {
      const d = JSON.parse(await arq.text());
      if (!Array.isArray(d.contas)) throw 0;
      const itens = Array.isArray(d.produtos) ? d.produtos : [];
      const boas = d.contas.filter(R.contaValida);
      const bons = itens.filter(R.produtoValido);
      if (bons.length) mudarProdutos(R.juntar(produtos, bons));
      if (boas.length) mudarContas(R.juntar(contas, boas));
      const ruins = d.contas.length + itens.length - boas.length - bons.length;
      const partes = [boas.length && contasN(boas.length), bons.length && `${bons.length} ${bons.length === 1 ? 'produto' : 'produtos'}`].filter(Boolean);
      avisar(`Cópia restaurada: ${partes.join(' e ') || 'nada para incluir'}.${ruins ? ` ${ruins} itens com problema ficaram de fora.` : ''}`);
    } catch { avisar('Esse arquivo não é uma cópia de segurança do app.'); }
  }

  // ---------- Eventos ----------
  const acoes = {
    nova: () => abrirForm(),
    preencher: abrirPreencher,
    periodo: () => abrirPeriodo(false),
    'periodo-lista': () => abrirPeriodo(true),
    'cal-este-mes': () => {
      cal.mes = R.hoje().slice(0, 7); cal.de = `${cal.mes}-01`; cal.ate = R.fimDoMes(cal.mes);
      desenharCalendario('[data-acao="cal-usar"]');
    },
    'cal-tudo': () => { filtros.periodo = 'tudo'; $('#detalhe').close(); desenhar(); },
    'limpar-periodo': () => { periodo = null; desenhar(); },
    'cal-mes': (b) => { cal.mes = R.somaMeses(`${cal.mes}-01`, Number(b.dataset.n)).slice(0, 7); desenharCalendario(`[data-acao="cal-mes"][data-n="${b.dataset.n}"]`); },
    'cal-dia': (b) => {
      const { d } = b.dataset;
      if (!cal.de || cal.ate || d < cal.de) { cal.de = d; cal.ate = null; } else cal.ate = d;
      desenharCalendario(`[data-d="${d}"]`);
    },
    'cal-atalho': (b) => {
      cal.de = R.hoje(); cal.ate = R.somaDias(cal.de, Number(b.dataset.n)); cal.mes = cal.de.slice(0, 7);
      desenharCalendario('[data-acao="cal-usar"]');
    },
    'cal-usar': () => {
      const p = { de: cal.de, ate: cal.ate || cal.de };
      if (cal.lista) filtros.periodo = p; else { periodo = p; window.scrollTo(0, 0); }
      $('#detalhe').close(); desenhar();
    },
    'novo-produto': () => abrirProduto(),
    'editar-produto': (b) => abrirProduto(produtos.find((p) => p.id === b.dataset.id)),
    'excluir-produto': () => {
      const id = aberto.produto;
      $('#detalhe').close();
      const marcar = (x) => mudarProdutos(produtos.map((p) => (p.id === id ? { ...p, excluida: x, alterada: Date.now() } : p)));
      marcar(true);
      avisar('Produto excluído. As compras já lançadas continuam.', () => marcar(false));
    },
    comprar: (b) => abrirForm(null, produtos.find((p) => p.id === b.dataset.id)),
    'usar-fornecedor': (b) => { campo('fornecedor').value = b.dataset.nome; campo('valor').focus(); },
    fechar: (b) => b.closest('dialog').close(),
    mes: (b) => { mes = R.somaMeses(`${mes}-01`, Number(b.dataset.n)).slice(0, 7); desenhar(); $(`[data-acao="mes"][data-n="${b.dataset.n}"]`).focus(); },
    'mes-atual': () => { mes = R.hoje().slice(0, 7); desenhar(); },
    'ir-mes': (b) => { periodo = null; mes = b.dataset.mes; desenhar(); window.scrollTo(0, 0); $('#tela').focus(); },
    detalhe: (b) => abrirDetalhe(b.dataset.id, Number(b.dataset.i)),
    situacao: (b) => pedirMudanca(b.dataset.id, Number(b.dataset.i)),
    'confirmar-mudanca': () => {
      const { id, i } = aConfirmar;
      $('#confirma').close();
      if (acharVenc(id, i)?.situacao === 'paga') { reabrir(id, i); avisar('A conta voltou para A PAGAR.'); } else pagar(aConfirmar);
    },
'det-pagar': () => {
      const a = ajusteDigitado();
      if (a === undefined) return;
      $('#detalhe').close();
      guardarAjuste(a);
      pedirMudanca(aberto.id, aberto.i);
    },
    'det-reabrir': () => { $('#detalhe').close(); reabrir(aberto.id, aberto.i); },
    'det-salvar': () => {
      if (!$('#det-valor').value.trim() && faltaValor(contas.find((c) => c.id === aberto.id))) return $('#detalhe').close();
      const a = ajusteDigitado();
      if (a === undefined) return;
      $('#detalhe').close();
      guardarAjuste(a);
    },
    editar: () => { $('#detalhe').close(); abrirForm(contas.find((c) => c.id === aberto.id)); },
    excluir: () => {
      $('#detalhe').close();
      const { id } = aberto;
      const marcar = (x) => trocar(id, (c) => ({ ...c, excluida: x, alterada: Date.now() }));
      marcar(true);
      avisar('Conta excluída com todas as parcelas.', () => marcar(false));
    },
    notificar: async () => { await Notification.requestPermission(); desenhar(); lembrar(); },
    agenda: arquivoAgenda,
    sincronizar: () => sincronizar(true),
    'aceitar-convite': async (b) => {
      b.disabled = true; b.textContent = 'Abrindo…'; $('#convite-erro').textContent = '';
      try { await ativarSync(convite); $('#confirma').close(); }
      catch (e) { $('#convite-erro').textContent = e.message; b.disabled = false; b.textContent = 'Tentar de novo'; }
    },
    'copiar-link': async () => {
      const url = linkAcesso();
      if (!url) return;
      try { await navigator.clipboard.writeText(url); avisar('Link copiado. Agora cole na conversa com a pessoa.'); }
      catch { avisar('O navegador não deixou copiar o link. Permita a área de transferência e tente de novo.'); }
    },
    'enviar-link': async () => {
      const url = linkAcesso();
      if (url) try { await navigator.share({ title: 'Contas a pagar', url }); } catch { /* A pessoa fechou a janela de envio. */ }
    },
    'desligar-sync': () => { delete cfg.sync; gravar('ajustes', cfg); desenhar(); avisar('Sincronização desligada. As contas continuam neste aparelho.'); },
    exportar: () => baixar(`contas-${R.hoje()}.json`, JSON.stringify({ versao: 1, contas, produtos }, null, 1), 'application/json'),
    importar: () => $('#arquivo').click(),
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.tela) { tela = b.dataset.tela; desenhar(); window.scrollTo(0, 0); }
    else if (b.dataset.acao) acoes[b.dataset.acao](b);
  });
  $('#tela').addEventListener('input', (e) => {
    if (e.target.id === 'busca-produto') { buscaProduto = e.target.value; $('#lista-produtos').innerHTML = listaProdutos(); return; }
    const n = e.target.dataset.filtro;
    if (!n) return;
    filtros[n] = e.target.value;
    if (n === 'modo') desenhar(); else $('#resultado').innerHTML = resultado();
  });
  $('#tela').addEventListener('change', (e) => {
    if (e.target.id === 'antecedencia') { cfg.antecedencia = Number(e.target.value); gravar('ajustes', cfg); }
    if (e.target.id === 'arquivo' && e.target.files[0]) { restaurar(e.target.files[0]); e.target.value = ''; }
  });
  $('#tela').addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'form-sync') ligarSync(e.target.elements); });

  // Outra aba do mesmo navegador alterou os dados.
  window.addEventListener('storage', (e) => { if (e.key === 'contas' || e.key === 'produtos') { contas = lerContas(); produtos = lerProdutos(); desenharSePuder(); } });
  window.addEventListener('online', agendarSync);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { desenharSePuder(); lembrar(); agendarSync(); } });
  setInterval(() => { desenharSePuder(); lembrar(); }, 15 * 60000);
  setInterval(() => { if (!document.hidden) agendarSync(); }, 60000); // Busca o que outras pessoas mudaram.
  window.addEventListener('hashchange', receberLink);

  desenhar();
  receberLink();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  navigator.storage?.persist?.().catch(() => {});
  if (cfg.sync) sincronizar().then(lembrar); else lembrar();
})();
