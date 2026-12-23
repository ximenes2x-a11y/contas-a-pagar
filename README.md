# Contas a pagar

Aplicativo para controlar contas, parcelas e compras recorrentes. Funciona no navegador do celular e do computador, em português e em reais.

As suas contas **não ficam neste repositório**. Elas ficam no seu aparelho e, se você quiser, em um segundo repositório privado.

## 1. Colocar no ar

1. No repositório, abra **Settings**. No fim da página, em **Change repository visibility**, mude para **Public**. No plano gratuito, o GitHub só publica páginas de repositórios públicos. Quem encontrar o endereço vê o aplicativo vazio, nunca as suas contas.
2. Ainda em **Settings**, abra **Pages**. Em **Branch**, escolha `main` e clique em **Save**.
3. Em alguns minutos o app abre em https://ximenes2x-a11y.github.io/contas-a-pagar/

## 2. Instalar

- **Android (Chrome):** abra o endereço, toque no menu e em **Adicionar à tela inicial**.
- **iPhone (Safari):** toque em Compartilhar e em **Adicionar à Tela de Início**.
- **Computador (Chrome ou Edge):** clique no ícone de instalar na barra de endereço.

## 3. Ver as mesmas contas no celular e no computador

Abra **Ajustes** no aplicativo e siga os três passos: criar o repositório privado `contas-dados`, criar uma chave de acesso só para ele e colar os dois dados. Repita a última parte no outro aparelho.

Depois de ligar no primeiro aparelho, use **Copiar link de acesso**, em **Ajustes**, para ligar os outros ou dar acesso a outra pessoa. Quem abre o link vê, muda e apaga as mesmas contas, então envie só para pessoas de confiança. O link leva a chave: não o publique. Para cancelar o acesso de todos, apague a chave no GitHub.

No iPhone, se adicionar o app à Tela de Início, abra o app por lá e cole o mesmo link em **Ajustes**.

A chave fica guardada no navegador. Não use essa opção em computador de outras pessoas. Quando a chave vencer, crie outra e ligue de novo; as contas não se perdem.

## Produtos e período

Em **Produtos** ficam os itens comprados várias vezes, sem dia certo. Toque em **Lançar compra** a cada compra. Na tela **Mês**, **Escolher período** abre um calendário para ver a estimativa entre duas datas. Na **Listagem**, o campo **Período** abre o mesmo calendário.

## 4. Lembretes

| Como | Funciona com o app fechado? |
| --- | --- |
| Aviso no topo da tela e notificação | Não. Aparecem ao abrir o app |
| Agenda (Ajustes, "Baixar vencimentos para a agenda", ou o link em cada conta) | Sim |
| E-mail diário pelo GitHub | Sim |

Os vencimentos colocados na agenda não mudam sozinhos quando você paga ou edita uma conta.

Para o e-mail diário, primeiro ligue a sincronização (passo 3). Depois, no repositório `contas-dados`, clique em **Add file**, **Create new file**, escreva o nome `.github/workflows/lembrete.yml` e cole o conteúdo de `lembrete-por-email/lembrete.yml`. O aviso chega por volta das 8h de Brasília, por e-mail ou pelo aplicativo do GitHub, conforme as suas [preferências de notificação](https://github.com/settings/notifications).

## Cópia de segurança

Em **Ajustes**, use **Baixar cópia** de vez em quando, principalmente se não ligar a sincronização. Limpar os dados do navegador apaga as contas daquele aparelho.
