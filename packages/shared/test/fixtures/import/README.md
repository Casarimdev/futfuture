# Arquivos de exemplo da importação

Dados fictícios. Os bytes são exatos (`.gitattributes` marca a pasta como binária): não abra e salve de novo num editor.

| Arquivo | Como foi feito |
| --- | --- |
| `excel-ptbr-windows-1252.csv` | CSV como o Excel em português salva: `;`, Windows-1252, CRLF |
| `excel-ptbr-utf8-bom.csv` | O mesmo em "CSV UTF-8": com BOM |
| `google-sheets.csv` | Como o Google Sheets baixa: `,`, UTF-8 sem BOM, LF |
| `excel.xlsx` | Salvo pelo Excel (Microsoft 365, Windows), por automação |
| `google-sheets.xlsx` | Falta: exportar pelo Google Sheets (Arquivo › Fazer download › .xlsx) |
| `libreoffice.xlsx` | Falta: salvar pelo LibreOffice Calc (Salvar como › Excel 2007-365) |

## Conteúdo das planilhas `.xlsx`

Uma aba, cabeçalho do modelo na linha 1:

| Nome do aluno | Nome do responsável | Telefone do responsável (WhatsApp) | Turma | Data de nascimento | Valor da mensalidade |
| --- | --- | --- | --- | --- | --- |
| João Conceição | Maria Conceição | (12) 99123-4567 (texto) | Sub-9 | 12/03/2017 (célula de data) | 150 |
| Ana-Luísa D'Ávila | Inês D'Ávila | 12988887777 (número) | (vazia) | 05/11/2014 (célula de data) | (vazia) |
| Lucas Peçanha (negrito) | Cláudia Peçanha | +55 12 9 9777-6666 (texto) | sub-11 | (vazia) | (vazia) |

O teste `test/import/realFiles.test.ts` roda para cada arquivo que existir.
