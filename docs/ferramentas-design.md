# Ferramentas de design do Claude Code

Skills que o Lucas instalou no Claude Code para elevar a qualidade visual. **Uso obrigatório em toda tarefa de tela**, a partir da tarefa 29. Elas ajudam a decidir e a revisar; quem manda continua sendo `docs/design-direcao-a.md` (cores, fontes, espaços, movimento) e o design system. Se uma skill sugerir algo que contradiz a direção A (outra paleta, outra fonte, emoji, gradiente chamativo), vale a direção A.

## Antes de começar uma tarefa de tela

1. **Confira se as skills estão disponíveis** (comando `/skills` ou a lista de skills da sessão) e diga no plano quais achou, com o nome exato. Se alguma não estiver instalada ou não carregar, avise o Lucas antes de seguir, sem instalar nada por conta própria.
2. Carregue cada uma no momento em que ela serve (tabela abaixo), não todas de uma vez no início.

## Quando usar cada uma

| Skill | O que é | Quando usar nesta base |
| --- | --- | --- |
| **Taste Skill** (`design-taste-frontend`, do repositório leonxlnx/taste-skill) | Regras de "bom gosto" para interfaces: hierarquia, espaço, tipografia, ritmo, evitar cara de modelo pronto | Ao montar a composição de cada seção e no acabamento final. Use para revisar espaçamentos, tamanhos de título, alinhamentos e excesso de elementos |
| **Web Design Guidelines** (`web-design-guidelines`, da Vercel, vercel-labs/agent-skills) | Revisão de código de interface contra boas práticas de UX e acessibilidade (foco, contraste, estados, formulários, links, movimento, responsividade) | Na revisão antes de entregar: rode a revisão nos arquivos alterados e corrija o que ela apontar. Liste no resumo o que foi corrigido |
| **Awesome Design** (coleção de referências de design, ex.: DESIGN.md de produtos conhecidos) | Referências de composição e padrões de sites e produtos de qualidade | Para decidir padrões de seção (hero, mosaico de recursos, FAQ, rodapé, cabeçalho fixo) e refinar detalhes. Use como inspiração de estrutura, nunca para copiar marca, texto ou tela de outro produto |
| **Image to Code** | Transforma uma imagem de referência em código de interface | Quando houver imagem de referência em `docs/design/` (ex.: `docs/design/landing/landing-computador.png`), para conferir fidelidade de layout. O código final usa o tema e os componentes do projeto, nunca cores ou tamanhos escritos na mão |

## Depois de implementar

- Conferência visual em 390 × 844 e 1440 × 900 (a rota `/dev/telas` ou a própria tela), sem quebra de linha estranha, sobreposição, texto cortado ou rolagem horizontal.
- Rode a **Web Design Guidelines** nos arquivos alterados.
- No resumo do PR: quais skills foram usadas, em que etapa, e o que mudou por causa de cada uma.
