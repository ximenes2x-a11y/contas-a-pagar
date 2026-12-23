// Sincronização opcional: guarda os dados em um repositório PRIVADO do próprio usuário.
(function () {
  'use strict';
  const ARQUIVO = 'dados.json';

  async function pedir(cfg, caminho, opcoes = {}) {
    let r;
    try {
      r = await fetch(`https://api.github.com/repos/${cfg.repo}${caminho}`, {
        ...opcoes, cache: 'no-store',
        headers: { Authorization: `Bearer ${cfg.chave}`, Accept: 'application/vnd.github+json' },
      });
    } catch { throw new Error('Sem conexão. Os dados estão salvos neste aparelho.'); }
    if (r.status === 401) throw new Error('A chave de acesso não é válida ou venceu. Crie outra no GitHub.');
    if (r.status === 403) throw new Error('A chave não tem permissão de leitura e escrita (Contents) nesse repositório.');
    return r;
  }

  const paraBase64 = (s) => {
    let b = '';
    for (const x of new TextEncoder().encode(s)) b += String.fromCharCode(x);
    return btoa(b);
  };
  const deBase64 = (s) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\s/g, '')), (c) => c.charCodeAt(0)));

  async function verificar(cfg) {
    const r = await pedir(cfg, '');
    if (r.status === 404) throw new Error('Repositório não encontrado. Confira o nome e se a chave dá acesso a ele.');
    if (!r.ok) throw new Error(`O GitHub respondeu com erro ${r.status}.`);
    if (!(await r.json()).private) throw new Error('Esse repositório é público. Use um repositório privado, para ninguém ver suas contas.');
  }

  // lerLocais() é chamada depois da resposta, para não perder o que mudou durante a espera.
  async function sincronizar(cfg, lerLocais, avisos) {
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      const r = await pedir(cfg, `/contents/${ARQUIVO}`);
      let remotos = { contas: [], produtos: [] }, sha;
      if (r.ok) {
        const arq = await r.json();
        sha = arq.sha;
        if (!arq.content && arq.size > 0) throw new Error('O arquivo de dados ficou grande demais para sincronizar.');
        try {
          const d = JSON.parse(deBase64(arq.content));
          remotos = { contas: d.contas.filter(Regras.contaValida), produtos: (d.produtos || []).filter(Regras.produtoValido) };
        } catch { throw new Error('O arquivo dados.json do repositório está danificado. Nada foi alterado.'); }
      } else if (r.status !== 404) throw new Error(`O GitHub respondeu com erro ${r.status}.`);

      const juntarCom = (l) => ({ contas: Regras.juntar(remotos.contas, l.contas), produtos: Regras.juntar(remotos.produtos, l.produtos) });
      const juntos = juntarCom(lerLocais());
      if (sha && JSON.stringify(juntos) === JSON.stringify(juntarCom({ contas: [], produtos: [] }))) return juntos;

      const corpo = JSON.stringify({ versao: 1, ...juntos, vencimentos: avisos(juntos.contas) });
      const w = await pedir(cfg, `/contents/${ARQUIVO}`, {
        method: 'PUT', body: JSON.stringify({ message: 'Atualiza contas', content: paraBase64(corpo), sha }),
      });
      if (w.ok) return juntos;
      if (w.status === 404) throw new Error('Repositório não encontrado ou sem permissão de escrita.');
      if (w.status !== 409 && w.status !== 422) throw new Error(`O GitHub respondeu com erro ${w.status}.`);
      // Outro aparelho gravou no mesmo instante: lê de novo e junta.
    }
    throw new Error('Não consegui sincronizar agora. Tente de novo em instantes.');
  }

  globalThis.Sync = { verificar, sincronizar };
})();
