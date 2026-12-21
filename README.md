# Contas a pagar — VidroSauna

Controle de dívidas e gastos (parcelados ou contínuos, mensais ou semanais), com marcação de parcelas pagas e projeção mês a mês por categoria e por nome.

Site estático (HTML + JS), dados no Supabase, publicado na Vercel.

## Arquivos

| Arquivo | Para quê |
| --- | --- |
| `index.html` | O app inteiro |
| `config.js` | URL e anon key do Supabase |
| `schema.sql` | Tabelas, regras de acesso (RLS) e tempo real |

## Como colocar no ar

1. **Supabase** → SQL Editor → cole e rode o `schema.sql`. No final, rode o `insert` com o(s) e-mail(s) que podem acessar:
   ```sql
   insert into public.contas_acesso (email) values ('seu-email@exemplo.com');
   ```
   Os e-mails precisam ter conta no Supabase Auth (as mesmas do Sistema OS servem).
2. **config.js** → preencha `supabaseUrl` e `supabaseAnonKey` (Supabase → Project Settings → API → Project URL e anon public key). Nunca use a service_role key.
3. **Vercel** → Add New → Project → importe este repositório do GitHub. Framework Preset: **Other**. Sem build command. Deploy.

Cada alteração enviada ao GitHub publica uma nova versão na Vercel automaticamente.

## Liberar ou tirar acesso de alguém

```sql
insert into public.contas_acesso (email) values ('pessoa@exemplo.com');
delete from public.contas_acesso where email = 'pessoa@exemplo.com';
```
