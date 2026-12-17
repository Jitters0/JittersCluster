Прочитай §21–22 CLUSTER_WORKLOG.md и начало CLUSTER_IMPROVEMENT_PLAN.md.
Запусти git status -sb && git log -3 --oneline и node bench/grid-probe.js.
Начни в apps/jitters_grid/probe.js sample() с разбора сводки владельца. В P при JittersCluster Off выбрать Left grid, открыть музыку дважды, Hide grid, сфотографировать две строки центрального экрана.

## Статус
Ветка test/native-media-windows, база 8a354fa4ca9bec05ff62cb93f607034153508382. Проверен Grid 1.2.0 fea3c017c24a36c148c65c62f83f65e4f48a4138, публикация только Grid в main c6a9bceea6775657790e29e14fe4fe01c0fe7834. Дальше не менять main, каналы Store, FPS и круиз. Личные фото и видео не публиковать. Новая геометрия по Grid 1.0.0 в §17, проверка слоёв в §18. На BMW исчезают и левые метки при каждом открытии CarPlay (§21). Синтетическая модель bench не может подтвердить, как KOMBI совмещает 0x202 и 0x203.

```sh
R="$(cd ../.cluster-research && pwd)"
D="$(mktemp -d "$R/photo.XXXXXX")"
git archive fea3c017c24a36c148c65c62f83f65e4f48a4138 | tar -x -C "$D"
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
SDK из x_call 4.25.3 и каталог по §0/16. Системный Node 24, приложение 8.16.2. Изменения на машину не отправлялись. Проверять на стоянке в P с основной темой Off. Сравнение сеток выполнено. Hide grid завершает показ. Для отключения при потере скорости нужно до 6.5 с. Следующий путь — shared/hud.js _nativeList, одновременно проверять slot 0x202 / 0x1000351 и target panel. Отдельно подтвердить признак входящего звонка.

## Кандидат окна
В test/native-media-windows также [Jitters TEST 1.3.23](https://github.com/Jitters0/JittersCluster/tree/b5f408b2345cc66f2d3f8f08a0364f2eaef3da9c/apps/jitters_test) и тест d4717e049fcb5623b2b89ec435db8634c9eb2550. Обновляет старый TEST, отдельный от JittersCluster. Не запускать одновременно с Grid. Владелец может скачивать только из main. В MGU Store обновить Grid из main. TEST остаётся в тестовой ветке до отдельного решения. На этом этапе достаточно обновить Grid до 1.2.0. В TEST режим окна только для M Dials. При неполных данных должен появляться штатный экран. Выход через Off в TEST.

Из корня репозитория в новом shell для §19 выполнить
```sh
R="$(cd ../.cluster-research && pwd)"
D="$(mktemp -d "$R/right.XXXXXX")"
git archive d4717e049fcb5623b2b89ec435db8634c9eb2550 | tar -x -C "$D"
cd "$D"
ln -s "$R/inputs/oap-sdk" oap-sdk
export MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" BENCH_NODE="$R/node8"
python3 kit/tools/build.py jitters_test
python3 kit/tools/build.py jitters_cluster
node bench/coexist.js
find dist/jitters_test/source/javascript -name '*.js' -print0 | xargs -0 -P 4 -n1 "$BENCH_NODE" --check
run_cluster_replay() (
  export BENCH_PORT="$1" BENCH_APP="$2" BENCH_STAGE="$D/dist/$2"
  BENCH_DATA="$(mktemp -d "$R/replay.XXXXXX")"
  export BENCH_DATA SCREEN_DIR="$BENCH_DATA"
  node bench/server.js "$2" >"$BENCH_DATA/server.log" 2>&1 &
  pid=$!
  trap 'kill "$pid"' EXIT
  sleep 2
  node "bench/$3.js" "$4"
)
run_cluster_replay 18828 jitters_cluster media
run_cluster_replay 18829 jitters_test right-window
BENCH_RENDERER=old run_cluster_replay 18830 jitters_test right-window old
run_cluster_replay 18831 jitters_test windows
```
