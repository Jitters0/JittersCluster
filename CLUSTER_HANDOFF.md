Прочитай §17–18 CLUSTER_WORKLOG.md и начало CLUSTER_IMPROVEMENT_PLAN.md.
Запусти git status -sb && git log -3 --oneline, затем тест ниже.
Начни с сравнения Left grid и Both grids на стоянке. Сопоставь исчезновение меток с появлением штатного списка.

## Статус
Ветка test/native-media-windows, база 8a354fa4ca9bec05ff62cb93f607034153508382. Проверен [Grid 1.1.0](https://github.com/Jitters0/JittersCluster/tree/61d3b5b617be52ef9978594f0043ec4396c2ef65/apps/jitters_grid). Не трогать main или каналы Store, FPS и круиз. Личные фото и видео не публиковать. Новая геометрия по Grid 1.0.0 в §17, проверка слоёв в §18. Ранее на BMW исчезали все правые метки. Синтетическая модель bench не может подтвердить, как KOMBI совмещает 0x202 и 0x203.

```sh
R="$(cd ../.cluster-research && pwd)"
D="$(mktemp -d "$R/photo.XXXXXX")"
git archive 61d3b5b617be52ef9978594f0043ec4396c2ef65 | tar -x -C "$D"
cd "$D"
ln -s "$R/inputs/oap-sdk" oap-sdk
MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" python3 kit/tools/build.py jitters_grid
export BENCH_NODE="$R/node8" BENCH_PORT=18691 BENCH_STAGE="$D/dist/jitters_grid" BENCH_DATA="$D/data"
node bench/server.js jitters_grid &
pid=$!
sleep 2
node bench/grid.js timeout
kill "$pid"
```
SDK из x_call 4.25.3 и каталог по §0/16. Системный Node 24, приложение 8.16.2. Изменения на машину не отправлялись. Проверять на стоянке в P с основной темой Off. Включить Left grid, открыть музыку, закрыть, включить Both grids и повторить в одном кадре. Hide grid завершает показ. Для отключения при потере скорости нужно до 6.5 с. Следующий путь — shared/hud.js _nativeList, одновременно проверять slot 0x202 / 0x1000351 и target panel. Отдельно подтвердить признак входящего звонка.
