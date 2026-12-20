# kinehue (núcleo)

Biblioteca usada pela aplicação web e pela linha de comando. O algoritmo é o mesmo do
`marcadores.py`: para cada área (ROI) -> BGR->HSV -> `inRange` -> mediana 5x5 ->
contornos externos -> área > `min_area` -> centroide pelos momentos -> marcador desenhado.

```bash
pip install -e .[test]
pytest
kinehue process video.mp4 --params params.json -o saida.mp4   # sem interface
kinehue                                                      # abre o app completo no navegador
```
