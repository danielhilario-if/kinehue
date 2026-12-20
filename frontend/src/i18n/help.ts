import type { Lang } from "./index";

export type Illustration =
  | "upload" | "areas" | "hsv" | "marker" | "process" | "download" | "redo" | "kinovea" | "angles" | "tips" | "privacy";

export interface HelpCard {
  id: Illustration;
  title: string;
  summary: string;
  steps: string[];
  tip?: string;
  /** Legenda dos números destacados na imagem. */
  legend?: string[];
}

const pt: HelpCard[] = [
  {
    id: "upload", legend: ["Nome do projeto, que aparece no topo da tela", "Área para arrastar ou escolher o vídeo"], title: "1. Enviar o vídeo", summary: "Arraste o arquivo para a página de Upload.",
    steps: [
      "No menu lateral, abra “Novo projeto” e dê um nome ao projeto (ex.: Voluntário 02, punho direito). Em branco, usamos o nome do arquivo.",
      "Arraste o arquivo para a área tracejada ou clique nela para escolher. Formatos aceitos: MP4, MOV, M4V, AVI e MKV.",
      "A barra mostra o envio. Vídeos 4K de 30 s (≈ 270 MB) levam alguns segundos, porque o envio é para o próprio computador.",
      "Ao terminar, o editor abre automaticamente no primeiro quadro do vídeo.",
      "Todos os projetos ficam em “Meus projetos”, de onde podem ser reabertos ou apagados.",
    ],
    tip: "Grave com a câmera fixa (tripé) e perpendicular ao plano do movimento: isso melhora a detecção e a medida de ângulos.",
  },
  {
    id: "areas", legend: ["Botão “+ Nova área”", "Área do antebraço", "Área do punho e da mão, cobrindo todo o arco do movimento"], title: "2. Desenhar as áreas", summary: "Uma área para cada região do corpo com marcadores.",
    steps: [
      "Clique em “+ Nova área” e arraste um retângulo sobre o quadro.",
      "A área deve cobrir toda a região por onde o marcador passa durante o movimento, não só a posição inicial. Use a barra de tempo para ver o início, o meio e o fim do movimento.",
      "Crie quantas áreas quiser (ex.: punho, cotovelo, ombro). Cada uma tem cor, raio e faixa HSV próprios.",
      "Clique numa área para selecioná-la e arraste para mover. Renomeie no campo de nome do painel lateral.",
      "Use “Duplicar” para criar outra área com os mesmos ajustes de cor.",
    ],
    tip: "Áreas menores reduzem falsos positivos: objetos da mesma cor fora da área são ignorados.",
  },
  {
    id: "hsv", legend: ["Prévia: resultado à esquerda, máscara HSV à direita e número de marcadores encontrados", "Faixa de cor (H, S, V) e área mínima"], title: "3. Ajustar a cor do marcador (HSV)", summary: "Faça a máscara mostrar só os marcadores.",
    steps: [
      "Atalho: clique em “Calibrar pela cor do marcador” e depois sobre o marcador no vídeo. O KineHue mede o tom ali, testa faixas em 30 quadros e escolhe a que acha exatamente 1 marcador no maior número deles.",
      "Se a área tem um só marcador, marque “Um marcador por área”: quando um reflexo ou uma tira escura passar pela faixa, fica só a mancha mais próxima do quadro anterior, sem saltos.",
      "H (matiz) define a cor; S (saturação), quão viva ela é; V (valor), o brilho. No padrão OpenCV, H vai de 0 a 180.",
      "Comece pela faixa de H: a barra colorida mostra o intervalo escolhido. Azul fica por volta de 100–130; verde, 40–80.",
      "Suba S mín e V mín até o fundo e a pele sumirem da máscara (lado direito da prévia).",
      "O contador no canto da prévia mostra quantos marcadores foram encontrados no quadro atual.",
      "Para vermelho, use H mín maior que H máx (ex.: 170 → 10): a faixa dá a volta no círculo de cor.",
      "“Área mín” descarta manchas pequenas (ruído). Aumente se aparecerem pontos soltos.",
    ],
    tip: "Confira a prévia em vários quadros. Sombras da órtese ou mudanças de luz são a causa mais comum de perda do marcador.",
  },
  {
    id: "marker", legend: ["Cor, raio e estilo do marcador desenhado", "Prévia já com o novo marcador"], title: "4. Escolher o marcador de saída", summary: "Cor, tamanho e estilo da marcação desenhada.",
    steps: [
      "Em “Marcador desenhado”, escolha uma das cores rápidas ou qualquer cor no seletor.",
      "Prefira cores que não existam na cena (vermelho puro, amarelo, magenta) para o software de análise rastrear sem confusão.",
      "Ajuste o raio em pixels. Em vídeos 4K, raios maiores (20–30 px) costumam ser mais fáceis de rastrear.",
      "Escolha “Bolinha cheia” ou “Anel”. O anel deixa ver o marcador original por dentro.",
      "A prévia mostra exatamente como o vídeo final vai ficar.",
    ],
  },
  {
    id: "process", legend: ["Botão “Processar vídeo”, que passa a mostrar a porcentagem", "Barra de progresso discreta, com “Cancelar”"], title: "5. Processar o vídeo", summary: "Acompanhe o progresso na barra de ferramentas.",
    steps: [
      "O nome do projeto aparece no topo da tela (“Projeto: …”). Clique nele para renomear.",
      "Clique em “Processar vídeo”. O botão passa a mostrar a porcentagem.",
      "Ao lado do botão aparece uma barra de progresso discreta, com a opção de cancelar.",
      "Você pode navegar pelo sistema enquanto processa; o contador em “Processamentos” no menu lateral mostra quantos estão em andamento.",
      "Ao terminar, abre sozinha uma janela com o vídeo processado e em quantos quadros cada área teve marcador detectado. Se fechar, reabra pelo botão “Resultado”.",
    ],
  },
  {
    id: "download", legend: ["Ver o vídeo processado antes de salvar", "Salvar o vídeo processado, com o nome de arquivo que você escolher", "CSV de detecção e parâmetros (JSON)"], title: "6. Baixar os resultados", summary: "Vídeo marcado, CSV de detecção e parâmetros.",
    steps: [
      "Ao terminar, a janela do resultado mostra o vídeo já processado, com os marcadores desenhados, e os mesmos controles do editor (quadro a quadro e velocidades). Para reabri-la, use o botão “Resultado” ou “Ver resultado” em “Processamentos”.",
      "Clique em “Salvar vídeo processado”, na janela do resultado ou em “Processamentos”.",
      "Escolha o nome do arquivo. Ele pode ser diferente do nome do processamento. No Chrome e no Edge abre a janela “Salvar como”, em que você também escolhe a pasta; no Safari o arquivo vai para Downloads.",
      "O vídeo sai em MP4 (H.264), na mesma resolução e taxa de quadros do original, com o áudio original.",
      "O CSV de detecção traz, para cada quadro e área, quantos marcadores foram achados e os centroides (x, y) com precisão subpixel.",
      "O JSON de parâmetros guarda as áreas, as faixas HSV, a cor e o raio usados. Importe-o em “Importar parâmetros” para repetir o mesmo ajuste em outro vídeo.",
    ],
    tip: "Guarde o JSON junto com os dados da pesquisa: ele documenta o processamento para a seção de métodos do artigo.",
  },
  {
    id: "redo", legend: ["Excluir este resultado e ajustar de novo"], title: "7. Não ficou bom? Refazer", summary: "Exclua o resultado e ajuste de novo no mesmo vídeo.",
    steps: [
      "Na janela do resultado, clique em “Excluir e refazer”, ou use “Excluir” na lista de Processamentos.",
      "Só o resultado é apagado: o vídeo original e as áreas continuam no editor.",
      "Ajuste a faixa HSV, a área ou o marcador e processe de novo.",
      "Ao reabrir um vídeo, as áreas do último processamento são carregadas automaticamente.",
    ],
  },
  {
    id: "kinovea", legend: ["Exemplo: marcadores desenhados pelo KineHue, rastreados num software de análise de movimento, com o ângulo do punho e a trajetória da mão"], title: "8. Usar o vídeo em análise de movimento", summary: "Rastrear os marcadores e medir ângulos.",
    steps: [
      "O vídeo gerado é um MP4 comum: abra-o no software de análise cinemática 2D que você já usa (por exemplo, Kinovea ou Tracker).",
      "Posicione os pontos de medida sobre os marcadores desenhados (ex.: cotovelo, processo estiloide e mão).",
      "Ative o rastreamento automático dos pontos. A cor sólida e contrastante dos marcadores facilita esse rastreamento.",
      "Exporte os dados (tempo × ângulo ou posição) em CSV ou planilha para análise. O CSV de detecção do KineHue já traz as coordenadas dos marcadores em cada quadro.",
    ],
    tip: "Se o rastreamento se perder, verifique no CSV de detecção os quadros sem marcador e ajuste a faixa HSV.",
  },
  {
    id: "angles", legend: ["Os pontos da medida (aqui, 3 pontos: proximal, vértice e distal)", "Tipo de medida: 3 pontos, entre 2 retas ou segmento", "Vídeo processado com o ângulo desenhado", "Mínimo, máximo, amplitude, média e o gráfico ângulo × tempo", "CSV e vídeo com o ângulo"], title: "9. Medir ângulos no KineHue", summary: "Ângulos entre marcadores, quadro a quadro, e todos juntos no mesmo gráfico.",
    steps: [
      "Processe o vídeo e abra “Ângulos” no menu lateral. Escolha o processamento na lista.",
      "A página abre num quadro em que os marcadores aparecem (círculos tracejados). Clique em “Escolher” no ponto proximal e clique no marcador; repita para o vértice (a articulação) e o ponto distal.",
      "Clicar fora dos marcadores cria um ponto fixo, útil quando um segmento não tem marcador (como o cotovelo no script original).",
      "Escolha o tipo de medida. 3 pontos: ângulo de uma articulação, entre os segmentos (0° a 180°, 180° = alinhados) ou o desvio do alinhamento (0° = reto, com sinal). Entre 2 retas: 4 pontos, o ângulo entre a reta A–B e a reta C–D, que não precisam se tocar. Segmento: 2 pontos, a inclinação de A–B em relação à horizontal ou à vertical da imagem. Nas medidas com sinal, o positivo é o sentido anti-horário na tela; “Inverter o sinal” troca.",
      "Clique em “Calcular ângulo”. Os pontos são seguidos quadro a quadro pelo marcador mais próximo; quadros em que algum ponto some ficam em branco.",
      "Veja mínimo, máximo, amplitude e média. Clique no gráfico ou em Mínimo/Máximo para ir ao quadro. Baixe o CSV ou gere o vídeo com o ângulo desenhado.",
      "Para medir outro ângulo no mesmo processamento, clique em “+ Novo”. Com dois ou mais salvos, aparece “Todos os ângulos juntos”: um gráfico com uma linha por ângulo, o CSV com uma coluna por ângulo e o vídeo com todos desenhados.",
    ],
    tip: "A medida é 2D, no plano da imagem: grave com a câmera parada e perpendicular ao plano do movimento. Movimentos fora desse plano aparecem menores do que são.",
  },
  {
    id: "tips", legend: ["Todo o movimento dentro do quadro, com folga", "Luz uniforme, sem sombras fortes", "Câmera fixa no tripé, perpendicular ao plano do movimento", "Marcador nítido, de cor que contraste com a cena"], title: "Boas práticas de gravação", summary: "Como gravar para a detecção funcionar melhor.",
    steps: [
      "Use marcadores de cor saturada que não apareçam na cena (azul ou verde costumam funcionar bem sobre a pele).",
      "Ilumine de forma uniforme e evite luz por trás do voluntário.",
      "Mantenha a câmera fixa, perpendicular ao plano do movimento e à mesma distância em todas as coletas.",
      "Prefira 60 fps ou mais para movimentos rápidos.",
      "Evite roupas e objetos da mesma cor do marcador perto da região de interesse.",
    ],
  },
  {
    id: "privacy", legend: ["Na página Sobre, o resumo de onde ficam os seus dados"], title: "Privacidade e dados", summary: "Tudo fica no seu computador.",
    steps: [
      "O sistema roda localmente: vídeos, resultados e contas ficam na pasta “data” do aplicativo.",
      "Cada usuário vê apenas os próprios vídeos e processamentos.",
      "Apagar um vídeo remove também todos os resultados dele.",
      "Para estudos com pacientes, siga as regras do seu comitê de ética sobre armazenamento e anonimização das imagens.",
    ],
  },
];

const en: HelpCard[] = [
  {
    id: "upload", legend: ["Project name, shown at the top of the screen", "Drop zone to drag or choose the video"], title: "1. Upload the video", summary: "Drag the file onto the Upload page.",
    steps: [
      "In the side menu, open “New project” and give the project a name (e.g., Volunteer 02, right wrist). If empty, the file name is used.",
      "Drag the file onto the dashed area or click it to choose. Accepted formats: MP4, MOV, M4V, AVI and MKV.",
      "The bar shows the upload. 30 s 4K videos (≈ 270 MB) take a few seconds, since the upload goes to your own computer.",
      "When it finishes, the editor opens on the first frame of the video.",
      "All projects are listed in “My projects”, where they can be reopened or deleted.",
    ],
    tip: "Record with a fixed camera (tripod) perpendicular to the plane of movement: this improves detection and angle measurement.",
  },
  {
    id: "areas", legend: ["“+ New area” button", "Forearm area", "Wrist and hand area, covering the whole range of motion"], title: "2. Draw the areas", summary: "One area for each body region with markers.",
    steps: [
      "Click “+ New area” and drag a rectangle on the frame.",
      "The area must cover the whole region the marker travels through during the movement, not only its initial position. Use the time bar to check the start, middle and end of the movement.",
      "Create as many areas as you need (e.g., wrist, elbow, shoulder). Each has its own color, radius and HSV range.",
      "Click an area to select it and drag to move it. Rename it in the name field of the side panel.",
      "Use “Duplicate” to create another area with the same color settings.",
    ],
    tip: "Smaller areas reduce false positives: objects of the same color outside the area are ignored.",
  },
  {
    id: "hsv", legend: ["Preview: result on the left, HSV mask on the right and number of markers found", "Color range (H, S, V) and minimum area"], title: "3. Tune the marker color (HSV)", summary: "Make the mask show only the markers.",
    steps: [
      "Shortcut: click “Calibrate from marker color” and then on the marker in the video. KineHue measures the hue there, tests ranges on 30 frames and picks the one that finds exactly 1 marker in most of them.",
      "If the area has a single marker, check “One marker per area”: when a reflection or a dark strap falls within the range, only the blob closest to the previous frame is kept, with no jumps.",
      "H (hue) defines the color; S (saturation) how vivid it is; V (value) the brightness. In OpenCV, H ranges from 0 to 180.",
      "Start with the H range: the colored bar shows the selected interval. Blue is around 100–130; green 40–80.",
      "Raise S min and V min until background and skin disappear from the mask (right side of the preview).",
      "The counter in the preview corner shows how many markers were found in the current frame.",
      "For red, use H min greater than H max (e.g., 170 → 10): the range wraps around the color circle.",
      "“Min area” discards small blobs (noise). Increase it if loose dots appear.",
    ],
    tip: "Check the preview on several frames. Shadows and lighting changes are the most common cause of lost markers.",
  },
  {
    id: "marker", legend: ["Color, radius and style of the drawn marker", "Preview with the new marker"], title: "4. Choose the output marker", summary: "Color, size and style of the drawn mark.",
    steps: [
      "Under “Drawn marker”, pick a quick color or any color in the picker.",
      "Prefer colors that do not exist in the scene (pure red, yellow, magenta) so the analysis software tracks without confusion.",
      "Adjust the radius in pixels. In 4K videos, larger radii (20–30 px) are usually easier to track.",
      "Choose “Filled dot” or “Ring”. The ring keeps the original marker visible inside.",
      "The preview shows exactly how the final video will look.",
    ],
  },
  {
    id: "process", legend: ["“Process video” button, which then shows the percentage", "Discreet progress bar, with “Cancel”"], title: "5. Process the video", summary: "Follow the progress in the toolbar.",
    steps: [
      "The project name is shown at the top of the screen (“Project: …”). Click it to rename.",
      "Click “Process video”. The button shows the percentage.",
      "A discreet progress bar appears next to the button, with a cancel option.",
      "You can keep using the system while it processes; the counter next to “Processing jobs” in the side menu shows how many are running.",
      "When it finishes, a window opens by itself with the processed video and in how many frames each area had a marker detected. If you close it, reopen it with the “Result” button.",
    ],
  },
  {
    id: "download", legend: ["View the processed video before saving", "Save the processed video, with the file name you choose", "Detection CSV and parameters (JSON)"], title: "6. Download the results", summary: "Marked video, detection CSV and parameters.",
    steps: [
      "When it finishes, the result window shows the processed video, with the markers drawn, and the same controls as the editor (frame by frame and speeds). To reopen it, use the “Result” button or “View result” in “Processing jobs”.",
      "Click “Save processed video”, in the result window or in “Processing jobs”.",
      "Choose the file name. It can be different from the processing name. In Chrome and Edge the “Save as” window opens, where you also choose the folder; in Safari the file goes to Downloads.",
      "The video is exported as MP4 (H.264), with the same resolution and frame rate as the original, and with the original audio.",
      "The detection CSV lists, for each frame and area, how many markers were found and their centroids (x, y) with sub-pixel precision.",
      "The parameters JSON stores the areas, HSV ranges, color and radius used. Import it with “Import parameters” to repeat the same settings on another video.",
    ],
    tip: "Keep the JSON with your research data: it documents the processing for the methods section of a paper.",
  },
  {
    id: "redo", legend: ["Delete this result and adjust again"], title: "7. Not good? Redo it", summary: "Delete the result and adjust again on the same video.",
    steps: [
      "In the result window, click “Delete and redo”, or use “Delete” in the Processing jobs list.",
      "Only the result is deleted: the original video and the areas stay in the editor.",
      "Adjust the HSV range, the area or the marker and process again.",
      "When you reopen a video, the areas of the last job are loaded automatically.",
    ],
  },
  {
    id: "kinovea", legend: ["Example: markers drawn by KineHue, tracked in motion analysis software, with the wrist angle and the hand trajectory"], title: "8. Use the video in motion analysis", summary: "Track the markers and measure angles.",
    steps: [
      "The output is a regular MP4: open it in the 2D kinematic analysis software you already use (for example, Kinovea or Tracker).",
      "Place the measurement points on the drawn markers (e.g., elbow, styloid process and hand).",
      "Enable automatic tracking of the points. The solid, contrasting color of the markers makes tracking easier.",
      "Export the data (time × angle or position) as CSV or spreadsheet for analysis. KineHue's detection CSV already has the marker coordinates in every frame.",
    ],
    tip: "If tracking is lost, check the frames without markers in the detection CSV and adjust the HSV range.",
  },
  {
    id: "angles", legend: ["The points of the measure (here, 3 points: proximal, vertex and distal)", "Measurement type: 3 points, between 2 lines or segment", "Processed video with the angle drawn", "Minimum, maximum, range, mean and the angle × time chart", "CSV and video with the angle"], title: "9. Measure angles in KineHue", summary: "Angles between markers, frame by frame, and all of them on one chart.",
    steps: [
      "Process the video and open “Angles” in the side menu. Pick the processing job from the list.",
      "The page opens on a frame where the markers are visible (dashed circles). Click “Choose” on the proximal point and click the marker; repeat for the vertex (the joint) and the distal point.",
      "Clicking away from the markers creates a fixed point, useful when a segment has no marker (like the elbow in the original script).",
      "Choose the measurement type. 3 points: a joint angle, between the segments (0° to 180°, 180° = aligned) or the deviation from alignment (0° = straight, signed). Between 2 lines: 4 points, the angle between line A–B and line C–D, which do not need to touch. Segment: 2 points, the tilt of A–B relative to the image horizontal or vertical. In signed measures, counterclockwise on screen is positive; “Invert the sign” swaps it.",
      "Click “Calculate angle”. The points are followed frame by frame using the nearest marker; frames where a point is missing are left blank.",
      "Check minimum, maximum, range and mean. Click the chart or Minimum/Maximum to go to that frame. Download the CSV or make the video with the angle drawn.",
      "To measure another angle on the same job, click “+ New”. With two or more saved, “All angles together” appears: one chart with a line per angle, a CSV with a column per angle and a video with all of them drawn.",
    ],
    tip: "This is a 2D measure in the image plane: record with a still camera perpendicular to the plane of motion. Motion outside that plane looks smaller than it is.",
  },
  {
    id: "tips", legend: ["The whole movement inside the frame, with margin", "Even lighting, no strong shadows", "Camera fixed on a tripod, perpendicular to the plane of motion", "Sharp marker in a color that contrasts with the scene"], title: "Recording best practices", summary: "How to record so detection works better.",
    steps: [
      "Use saturated marker colors that do not appear in the scene (blue or green usually work well on skin).",
      "Light the scene evenly and avoid backlight behind the subject.",
      "Keep the camera fixed, perpendicular to the plane of movement and at the same distance in every session.",
      "Prefer 60 fps or more for fast movements.",
      "Avoid clothes and objects of the marker color near the region of interest.",
    ],
  },
  {
    id: "privacy", legend: ["The About page summarizes where your data stays"], title: "Privacy and data", summary: "Everything stays on your computer.",
    steps: [
      "The system runs locally: videos, results and accounts are stored in the app “data” folder.",
      "Each user sees only their own videos and jobs.",
      "Deleting a video also deletes all its results.",
      "For studies with patients, follow your ethics committee rules on image storage and anonymization.",
    ],
  },
];

const es: HelpCard[] = [
  {
    id: "upload", legend: ["Nombre del proyecto, que aparece en la parte superior", "Zona para arrastrar o elegir el video"], title: "1. Subir el video", summary: "Arrastre el archivo a la página de carga.",
    steps: [
      "En el menú lateral, abra “Nuevo proyecto” y dé un nombre al proyecto (ej.: Voluntario 02, muñeca derecha). Si queda vacío, se usa el nombre del archivo.",
      "Arrastre el archivo al área punteada o haga clic para elegirlo. Formatos aceptados: MP4, MOV, M4V, AVI y MKV.",
      "La barra muestra la carga. Videos 4K de 30 s (≈ 270 MB) tardan unos segundos, porque la carga es a su propia computadora.",
      "Al terminar, el editor se abre en el primer cuadro del video.",
      "Todos los proyectos quedan en “Mis proyectos”, donde se pueden reabrir o eliminar.",
    ],
    tip: "Grabe con la cámara fija (trípode) y perpendicular al plano del movimiento: mejora la detección y la medición de ángulos.",
  },
  {
    id: "areas", legend: ["Botón “+ Nueva área”", "Área del antebrazo", "Área de la muñeca y la mano, cubriendo todo el arco del movimiento"], title: "2. Dibujar las áreas", summary: "Un área para cada región del cuerpo con marcadores.",
    steps: [
      "Haga clic en “+ Nueva área” y arrastre un rectángulo sobre el cuadro.",
      "El área debe cubrir toda la región por donde pasa el marcador durante el movimiento, no solo la posición inicial. Use la barra de tiempo para ver el inicio, la mitad y el fin del movimiento.",
      "Cree cuantas áreas necesite (ej.: muñeca, codo, hombro). Cada una tiene su color, radio y rango HSV.",
      "Haga clic en un área para seleccionarla y arrástrela para moverla. Cambie el nombre en el panel lateral.",
      "Use “Duplicar” para crear otra área con los mismos ajustes de color.",
    ],
    tip: "Las áreas pequeñas reducen falsos positivos: los objetos del mismo color fuera del área se ignoran.",
  },
  {
    id: "hsv", legend: ["Vista previa: resultado a la izquierda, máscara HSV a la derecha y número de marcadores encontrados", "Rango de color (H, S, V) y área mínima"], title: "3. Ajustar el color del marcador (HSV)", summary: "Haga que la máscara muestre solo los marcadores.",
    steps: [
      "Atajo: haga clic en “Calibrar por el color del marcador” y luego sobre el marcador en el video. KineHue mide el tono allí, prueba rangos en 30 cuadros y elige el que encuentra exactamente 1 marcador en la mayoría.",
      "Si el área tiene un solo marcador, marque “Un marcador por área”: cuando un reflejo o una tira oscura entra en el rango, solo se conserva la mancha más cercana al cuadro anterior, sin saltos.",
      "H (matiz) define el color; S (saturación), qué tan vivo es; V (valor), el brillo. En OpenCV, H va de 0 a 180.",
      "Empiece por el rango de H: la barra de colores muestra el intervalo elegido. El azul está alrededor de 100–130; el verde, 40–80.",
      "Suba S mín y V mín hasta que el fondo y la piel desaparezcan de la máscara (lado derecho de la vista previa).",
      "El contador de la vista previa muestra cuántos marcadores se encontraron en el cuadro actual.",
      "Para el rojo, use H mín mayor que H máx (ej.: 170 → 10): el rango da la vuelta al círculo de color.",
      "“Área mín” descarta manchas pequeñas (ruido). Auméntela si aparecen puntos sueltos.",
    ],
    tip: "Revise la vista previa en varios cuadros. Las sombras y los cambios de luz son la causa más común de pérdida del marcador.",
  },
  {
    id: "marker", legend: ["Color, radio y estilo del marcador dibujado", "Vista previa con el nuevo marcador"], title: "4. Elegir el marcador de salida", summary: "Color, tamaño y estilo de la marca dibujada.",
    steps: [
      "En “Marcador dibujado”, elija un color rápido o cualquier color en el selector.",
      "Prefiera colores que no existan en la escena (rojo puro, amarillo, magenta) para que el software de análisis rastree sin confusión.",
      "Ajuste el radio en píxeles. En videos 4K, radios mayores (20–30 px) suelen rastrearse mejor.",
      "Elija “Círculo relleno” o “Anillo”. El anillo deja ver el marcador original por dentro.",
      "La vista previa muestra exactamente cómo quedará el video final.",
    ],
  },
  {
    id: "process", legend: ["Botón “Procesar video”, que pasa a mostrar el porcentaje", "Barra de progreso discreta, con “Cancelar”"], title: "5. Procesar el video", summary: "Siga el progreso en la barra de herramientas.",
    steps: [
      "El nombre del proyecto aparece en la parte superior (“Proyecto: …”). Haga clic en él para renombrarlo.",
      "Haga clic en “Procesar video”. El botón muestra el porcentaje.",
      "Junto al botón aparece una barra de progreso discreta, con la opción de cancelar.",
      "Puede seguir usando el sistema mientras procesa; el contador junto a “Procesamientos” en el menú lateral muestra cuántos están en curso.",
      "Al terminar, se abre sola una ventana con el video procesado y en cuántos cuadros cada área tuvo marcador detectado. Si la cierra, reábrala con el botón “Resultado”.",
    ],
  },
  {
    id: "download", legend: ["Ver el video procesado antes de guardarlo", "Guardar el video procesado, con el nombre de archivo que usted elija", "CSV de detección y parámetros (JSON)"], title: "6. Descargar los resultados", summary: "Video marcado, CSV de detección y parámetros.",
    steps: [
      "Al terminar, la ventana del resultado muestra el video ya procesado, con los marcadores dibujados, y los mismos controles del editor (cuadro a cuadro y velocidades). Para reabrirla, use el botón “Resultado” o “Ver resultado” en “Procesamientos”.",
      "Haga clic en “Guardar video procesado”, en la ventana del resultado o en “Procesamientos”.",
      "Elija el nombre del archivo. Puede ser distinto del nombre del procesamiento. En Chrome y Edge se abre la ventana “Guardar como”, donde también elige la carpeta; en Safari el archivo va a Descargas.",
      "El video se exporta en MP4 (H.264), con la misma resolución y tasa de cuadros del original, y con el audio original.",
      "El CSV de detección indica, para cada cuadro y área, cuántos marcadores se encontraron y sus centroides (x, y) con precisión subpíxel.",
      "El JSON de parámetros guarda las áreas, los rangos HSV, el color y el radio usados. Impórtelo en “Importar parámetros” para repetir el ajuste en otro video.",
    ],
    tip: "Guarde el JSON con los datos de la investigación: documenta el procesamiento para la sección de métodos de un artículo.",
  },
  {
    id: "redo", legend: ["Eliminar este resultado y ajustar de nuevo"], title: "7. ¿No quedó bien? Rehacer", summary: "Elimine el resultado y ajuste de nuevo en el mismo video.",
    steps: [
      "En la ventana del resultado, haga clic en “Eliminar y rehacer”, o use “Eliminar” en la lista de Procesamientos.",
      "Solo se elimina el resultado: el video original y las áreas siguen en el editor.",
      "Ajuste el rango HSV, el área o el marcador y procese de nuevo.",
      "Al reabrir un video, las áreas del último procesamiento se cargan automáticamente.",
    ],
  },
  {
    id: "kinovea", legend: ["Ejemplo: marcadores dibujados por KineHue, seguidos en un software de análisis de movimiento, con el ángulo de la muñeca y la trayectoria de la mano"], title: "8. Usar el video en análisis de movimiento", summary: "Rastrear los marcadores y medir ángulos.",
    steps: [
      "El video generado es un MP4 común: ábralo en el software de análisis cinemático 2D que ya utiliza (por ejemplo, Kinovea o Tracker).",
      "Coloque los puntos de medida sobre los marcadores dibujados (ej.: codo, apófisis estiloides y mano).",
      "Active el seguimiento automático de los puntos. El color sólido y contrastante de los marcadores facilita ese seguimiento.",
      "Exporte los datos (tiempo × ángulo o posición) en CSV u hoja de cálculo para el análisis. El CSV de detección de KineHue ya trae las coordenadas de los marcadores en cada cuadro.",
    ],
    tip: "Si se pierde el seguimiento, revise en el CSV de detección los cuadros sin marcador y ajuste el rango HSV.",
  },
  {
    id: "angles", legend: ["Los puntos de la medida (aquí, 3 puntos: proximal, vértice y distal)", "Tipo de medida: 3 puntos, entre 2 rectas o segmento", "Video procesado con el ángulo dibujado", "Mínimo, máximo, amplitud, media y el gráfico ángulo × tiempo", "CSV y video con el ángulo"], title: "9. Medir ángulos en KineHue", summary: "Ángulos entre marcadores, cuadro a cuadro, y todos juntos en el mismo gráfico.",
    steps: [
      "Procese el video y abra “Ángulos” en el menú lateral. Elija el procesamiento en la lista.",
      "La página abre en un cuadro donde se ven los marcadores (círculos discontinuos). Haga clic en “Elegir” en el punto proximal y luego en el marcador; repita para el vértice (la articulación) y el punto distal.",
      "Hacer clic fuera de los marcadores crea un punto fijo, útil cuando un segmento no tiene marcador (como el codo en el script original).",
      "Elija el tipo de medida. 3 puntos: ángulo de una articulación, entre los segmentos (0° a 180°, 180° = alineados) o la desviación de la alineación (0° = recto, con signo). Entre 2 rectas: 4 puntos, el ángulo entre la recta A–B y la recta C–D, que no necesitan tocarse. Segmento: 2 puntos, la inclinación de A–B respecto a la horizontal o la vertical de la imagen. En las medidas con signo, el sentido antihorario en la pantalla es positivo; “Invertir el signo” lo cambia.",
      "Haga clic en “Calcular ángulo”. Los puntos se siguen cuadro a cuadro por el marcador más cercano; los cuadros en que falta un punto quedan en blanco.",
      "Vea mínimo, máximo, amplitud y media. Haga clic en el gráfico o en Mínimo/Máximo para ir a ese cuadro. Descargue el CSV o genere el video con el ángulo dibujado.",
      "Para medir otro ángulo en el mismo procesamiento, haga clic en “+ Nuevo”. Con dos o más guardados aparece “Todos los ángulos juntos”: un gráfico con una línea por ángulo, el CSV con una columna por ángulo y el video con todos dibujados.",
    ],
    tip: "La medida es 2D, en el plano de la imagen: grabe con la cámara quieta y perpendicular al plano del movimiento. Los movimientos fuera de ese plano parecen menores de lo que son.",
  },
  {
    id: "tips", legend: ["Todo el movimiento dentro del cuadro, con margen", "Luz uniforme, sin sombras fuertes", "Cámara fija en trípode, perpendicular al plano del movimiento", "Marcador nítido, de un color que contraste con la escena"], title: "Buenas prácticas de grabación", summary: "Cómo grabar para que la detección funcione mejor.",
    steps: [
      "Use marcadores de color saturado que no aparezcan en la escena (azul o verde suelen funcionar bien sobre la piel).",
      "Ilumine de forma uniforme y evite la luz detrás del voluntario.",
      "Mantenga la cámara fija, perpendicular al plano del movimiento y a la misma distancia en todas las sesiones.",
      "Prefiera 60 fps o más para movimientos rápidos.",
      "Evite ropa y objetos del color del marcador cerca de la región de interés.",
    ],
  },
  {
    id: "privacy", legend: ["La página Acerca de resume dónde quedan sus datos"], title: "Privacidad y datos", summary: "Todo queda en su computadora.",
    steps: [
      "El sistema funciona localmente: videos, resultados y cuentas quedan en la carpeta “data” de la aplicación.",
      "Cada usuario ve solo sus propios videos y procesamientos.",
      "Eliminar un video también elimina todos sus resultados.",
      "En estudios con pacientes, siga las normas de su comité de ética sobre almacenamiento y anonimización de imágenes.",
    ],
  },
];

export const HELP: Record<Lang, HelpCard[]> = { pt, en, es };
