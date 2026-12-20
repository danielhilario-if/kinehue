<p align="center"><img src="frontend/public/logo.svg" width="96" alt="Logo do KineHue"></p>

# KineHue

O KineHue é uma ferramenta local, usada pelo navegador, para **análise de movimento 2D com marcadores coloridos na pele**. Ele:

- **detecta marcadores coloridos** (segmentação de cor HSV) em uma ou mais regiões de cada quadro do vídeo;
- **redesenha os marcadores** como pontos sólidos, na cor e no tamanho que você escolher, para facilitar o rastreamento em softwares de cinemática 2D como o Kinovea ou o Tracker;
- **mede ângulos 2D** quadro a quadro: o ângulo de uma articulação com três marcadores (proximal, vértice e distal), o ângulo entre duas retas (A–B e C–D) ou a inclinação de um segmento em relação à horizontal ou à vertical da imagem, com gráfico, estatísticas, CSV e, se quiser, um vídeo com o ângulo desenhado; vários ângulos do mesmo vídeo podem ser vistos juntos (um gráfico, um CSV, um vídeo);
- exporta um **CSV por quadro** com o centroide subpixel de cada marcador e um **JSON** com todos os parâmetros, para reprodutibilidade.

Serve para qualquer segmento do corpo filmado de lado com marcadores coloridos. **Os vídeos não saem do computador do pesquisador**: o KineHue roda em `localhost` e não envia dados para lugar nenhum.

A interface está em português, inglês e espanhol. English version: [README.md](README.md).

## Instalação

O KineHue precisa do **Python 3.10 ou mais recente** (recomendado 3.12+; o `requirements.txt` com versões fixas pede 3.12+). **Não** é preciso Node.js: a interface já vem compilada no repositório. O **ffmpeg** é instalado junto com o pacote (pelo `imageio-ffmpeg`); se o computador já tiver ffmpeg, ele é usado.

### Opção 1: pip, direto do GitHub (recomendada)

```bash
python3 -m venv kinehue-env
source kinehue-env/bin/activate          # Windows: kinehue-env\Scripts\activate
pip install "git+https://github.com/<usuario>/kinehue.git"
kinehue
```

### Opção 2: clonar o repositório (versões exatas testadas)

```bash
git clone https://github.com/<usuario>/kinehue.git
cd kinehue
python3 -m venv .venv
source .venv/bin/activate                # Windows: .venv\Scripts\activate
pip install -r requirements.txt          # versões fixas usadas nos testes, mais o próprio KineHue
kinehue
```

Com conda: `conda env create -f environment.yml`, depois `conda activate kinehue` e `kinehue`.

### Opção 3: Docker

```bash
git clone https://github.com/<usuario>/kinehue.git
cd kinehue
docker compose up --build
```

Depois abra **http://127.0.0.1:8765**. Os dados ficam em `~/KineHue-data` (outra pasta: `KINEHUE_DATA=/caminho docker compose up`).

### Como abrir

`kinehue` inicia o servidor local e abre **http://127.0.0.1:8765** no navegador. Para encerrar, `Ctrl+C`.

| Comando | O que faz |
|---|---|
| `kinehue --port 9000` | usa outra porta (se a 8765 estiver ocupada, a próxima livre é usada sozinha) |
| `kinehue --data-dir D:\kinehue` | onde ficam vídeos, resultados e o banco (padrão `~/KineHue-data`, a mesma pasta do Docker) |
| `kinehue --no-browser` | não abre o navegador |
| `kinehue process video.mp4 --params areas.json` | processa um vídeo pela linha de comando, sem a interface |
| `kinehue --version` | mostra a versão |

ffmpeg do sistema (opcional): macOS `brew install ffmpeg`, Windows `winget install Gyan.FFmpeg`, Ubuntu/Debian `sudo apt install ffmpeg`. Para forçar um binário: `KINEHUE_FFMPEG=/caminho/do/ffmpeg`.

## Fluxo de uso

1. **Novo projeto**: dê um nome ao projeto e arraste o vídeo (MP4, MOV, M4V, AVI, MKV).
2. **Áreas**: desenhe um retângulo em volta de cada região com marcadores (por exemplo, antebraço e punho/mão). Só as cores dentro de uma área são consideradas.
3. **Cor do marcador**: clique num marcador para calibrar a faixa HSV automaticamente, ou ajuste H, S, V e a área mínima com prévia ao vivo (resultado | máscara) e contador. "Um marcador por área" mantém um único marcador estável quando aparecem manchas soltas.
4. **Marcador de saída**: cor, raio e estilo (bolinha cheia ou anel).
5. **Processar**: o vídeo processado (H.264, com a resolução, a taxa de quadros e o áudio do original) abre numa janela de resultado com player e zoom; salve com o nome de arquivo que quiser, junto com o CSV de detecção e o JSON de parâmetros.
6. **Ângulos**: escolha um processamento e o tipo de medida. *3 pontos*: clique nos marcadores proximal, vértice e distal (ou num ponto fixo) e escolha o ângulo entre os segmentos (0 a 180°) ou o desvio do alinhamento com sinal. *Entre 2 retas*: quatro pontos, o ângulo entre a reta A–B e a reta C–D (0 a 180°, ou com sinal). *Segmento*: dois pontos, a inclinação com sinal de A–B em relação à horizontal ou à vertical da imagem. Nos ângulos com sinal, o positivo é o sentido anti-horário na tela. Cada ângulo traz mínimo, máximo, amplitude, média ± DP, quadros válidos, o gráfico ângulo × tempo, o CSV e, se quiser, o vídeo com o ângulo desenhado. Com dois ou mais ângulos salvos, *Todos os ângulos juntos* mostra todos no mesmo gráfico e exporta um CSV (uma coluna por ângulo) e um vídeo.
7. **Exemplos**: vídeos com licença aberta (um pé com quatro marcadores azuis, do Zenodo, e um punho sintético) que abrem como projeto, já com as áreas configuradas.

**Medida 2D.** Os ângulos são medidos no plano da imagem. Valem quando a câmera está parada e perpendicular ao plano do movimento; movimentos fora desse plano aparecem menores do que são.

## Método

Para cada quadro e cada área, o KineHue:

1. recorta a região de interesse;
2. converte de BGR para HSV;
3. aplica `inRange` (quando H mín > H máx, a faixa de matiz dá a volta, como no vermelho);
4. aplica um filtro de mediana 5×5;
5. encontra os contornos externos e descarta os de área ≤ área mínima;
6. calcula o centroide pelos momentos de imagem.

A detecção é sempre feita no quadro original, antes de qualquer desenho, por isso áreas sobrepostas não interferem umas nas outras. Nos ângulos, cada marcador escolhido é seguido quadro a quadro pelo centroide detectado mais próximo; marcadores da mesma área são escolhidos em conjunto, pelos pares mais próximos primeiro, e nunca se trocam.

## Arquivos gerados

| Arquivo | Conteúdo |
|---|---|
| `<nome>.mp4` | vídeo processado com os marcadores redesenhados |
| `<nome>_deteccao.csv` | `frame, tempo_s, area, n_marcadores, centroides_xy` (subpixel, `x,y;x,y`) |
| `<nome>_params.json` | todas as áreas e parâmetros; pode ser importado de novo no editor |
| `<nome>_angulo_<ângulo>.csv` | `frame, tempo_s, angulo_graus` e as coordenadas dos pontos |
| `<nome>_angulo_<ângulo>.mp4` | vídeo com o ângulo desenhado (opcional) |
| `<nome>_angulos_todos.csv` | `frame, tempo_s` e uma coluna por ângulo salvo |
| `<nome>_angulos_todos.mp4` | vídeo com todos os ângulos salvos e uma legenda com os valores (opcional) |

## Observações

- **Vídeos 4K e memória.** O processamento roda num processo separado. Se o sistema o encerrar por falta de memória, ele é refeito sozinho num modo econômico. No Docker Desktop, deixe 4 GB ou mais (Settings > Resources > Memory).
- **Esqueci minha senha.** O link de redefinição (vale 1 hora) aparece no terminal onde o `kinehue` está rodando (Docker: `docker compose logs kinehue`). Para enviar por e-mail, defina `KINEHUE_EMAIL_HOST`, `KINEHUE_EMAIL_USER` e `KINEHUE_EMAIL_PASSWORD` (e, se precisar, `_PORT`, `_TLS`, `_FROM`).

## Estrutura do repositório

```
core/kinehue/   detecção, processamento do vídeo, ângulos, linha de comando (pacote Python "kinehue")
backend/        Django + Django REST Framework: projetos, processamentos, ângulos, exemplos
backend/webui/  interface compilada (gerada por "npm run build" em frontend/ e mantida no repositório)
frontend/       código da interface em React + TypeScript (Vite)
pyproject.toml  pacote pip (núcleo + backend + interface compilada); requirements.txt tem as versões fixas
Dockerfile, docker-compose.yml, environment.yml
```

## Desenvolvimento e testes

```bash
pip install -e "core[test]" -r backend/requirements.txt
cd core && pytest                            # núcleo: detecção, vídeo, calibração, ângulos
cd backend && python manage.py test videos   # API
cd frontend && npm ci && npm run dev         # interface com recarga automática (chamadas /api vão para o Django em :8000)
cd frontend && npm run build                 # atualiza backend/webui (faça commit)
```

Os mesmos testes rodam a cada push (GitHub Actions, `.github/workflows/tests.yml`).

## Privacidade

Tudo roda no seu computador. Vídeos, resultados e o banco ficam na pasta de dados (`~/KineHue-data` por padrão). Cada conta de usuário vê só os próprios projetos.

## Créditos dos dados de exemplo

`backend/examples/pe_marcadores_azuis.mp4`: Subject 3 de Rodriguez-Quiñonez JC, Trujillo-Hernández G, Flores-Fuentes W. *MLA and MJA Anthropometric angular measurements on the foot*. Zenodo, 2023. https://doi.org/10.5281/zenodo.10278796 (CC BY 4.0, sem alterações). `demo_desenho.mp4` é uma animação simples gerada por computador, sem participantes. `demo_sintetico.mp4` é uma cena gerada por computador (imagem de IA), sem participantes; o ângulo do punho segue uma trajetória real (só coordenadas).

## Licença

Distribuído sob a licença MIT. Veja [LICENSE](LICENSE).
