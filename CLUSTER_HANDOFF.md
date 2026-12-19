Прочитай §30 CLUSTER_WORKLOG.md и раздел Concept в bench/README.md.
Запусти git status -sb && git log -3 --oneline, затем node tools/bake_concept.js --check и блок ниже.
Начни с bench/concept.js run() и shared/hud.js _panelFailed() при новом сообщении G30. Не менять main.

Ветка test/concept-audit от c8f2cc6ac150eb5efa9900e56825d398c9ae5207 (test/runtime-cleanup). Проверенный код a6b915a56f650eb605c15ca982e39d31842d1cb7. Исходная main 3dac0933da2e4173772b4b84aecd9c5de82b6648. Версии Cluster 1.3.19 и Cruise 1.0.0 оставлены без повышения, обновление Store не опубликовано. Включена работа §27. Ускорены шкалы Concept, проверены оба режима рендерера, нехватка памяти и слоёв, подписки, текстовые поля и переключение тем. Не переносить оценку нагрузки шейдеров и интервалы JS на физическую приборку.

SDK из x_call 4.25.3 и каталог 0.1.0 из §0/25 остаются вне git. Host Node 24, приложение Node 8.16.2, Python с Playwright, Chromium в /usr/bin/chromium или задать CHROMIUM. Сборка в отдельном пустом каталоге. Для запуска из клона после проверки ветки выполнить в bash с доступом к локальным сокетам.

```bash
set -e
R="$(cd ../.cluster-research && pwd)"
D=$(mktemp -d "$R/audit.XXXXXX")
git archive a6b915a56f650eb605c15ca982e39d31842d1cb7 | tar -x -C "$D"
cd "$D"
ln -s "$R/inputs/oap-sdk" oap-sdk
export MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" BENCH_NODE="$R/node8"
python3 kit/tools/build.py jitters_cluster
python3 kit/tools/build.py jitters_cruise
node bench/cruise.js && node bench/signals-order.js && node bench/motion.js
"$BENCH_NODE" bench/runtime-cleanup.js
python3 bench/cruise-catalog.py "$MGU_SOMEIP_CATALOG" dist/jitters_cruise/source/manifest.json
BENCH_DATA=$(mktemp -d) "$BENCH_NODE" bench/cruise-sources.js
BENCH_DATA=$(mktemp -d) "$BENCH_NODE" bench/cruise-sources.js real
find dist/*/source/javascript -name '*.js' -print0 | xargs -0 -P4 -n1 "$BENCH_NODE" --check
node tools/shader_budget.js --all
python3 bench/check-shaders.py
node bench/startup.js dist/jitters_cluster concept 5
node bench/startup.js dist/jitters_cluster m5 3
export BENCH_CATALOG="$MGU_SOMEIP_CATALOG" BENCH_STAGE="$PWD/dist/jitters_cluster"
# На каждый запуск создаётся отдельный BENCH_DATA. Для сравнения §28 собрать c8f2cc6 и повторить только replay concept.
run_cluster_case() (
    export BENCH_DATA=$(mktemp -d) BENCH_PORT=19032
    export BENCH_TRACE="$BENCH_DATA/trace" SCREEN_DIR="$BENCH_DATA"
    if test "$1" != m5; then echo '{"starts":1}' > "$BENCH_DATA/session.json"; fi
    NODE_OPTIONS="--require $PWD/bench/catalog-fixture.js" node bench/server.js > "$BENCH_DATA/server.log" 2>&1 &
    pid=$!
    trap 'kill "$pid"' EXIT
    sleep 2
    case "$1" in
      m5) SECONDS_PER_THEME=30 node bench/replay.js "$BENCH_TRACE" m5 ;;
      five) node bench/replay.js "$BENCH_TRACE" ;;
      concept30) SECONDS_PER_THEME=30 node bench/replay.js "$BENCH_TRACE" concept ;;
      concept6) SECONDS_PER_THEME=6 node bench/replay.js "$BENCH_TRACE" concept ;;
      *) node "bench/$1.js" "${@:2}" ;;
    esac
    grep -c 'bench catalog read' "$BENCH_DATA/server.log" || true
)
run_cluster_case stress 70 12
BENCH_LAYER_CAP=8 run_cluster_case stress variants
BENCH_LAYER_CAP=8 run_cluster_case stress limited
BENCH_CLIENT_LAYERS=8 run_cluster_case stress refused
BENCH_LAYER_CAP=8 run_cluster_case concept
BENCH_LAYER_CAP=8 BENCH_RENDERER=old run_cluster_case concept
EXPECT_STOCK=1 BENCH_LAYER_CAP=8 BENCH_PIXEL_MIB=5 run_cluster_case concept
run_cluster_case windows
BENCH_RENDERER=old run_cluster_case windows old
BENCH_NEEDLE_MS=30000 run_cluster_case partial
run_cluster_case media
run_cluster_case concept6
run_cluster_case concept30
```

Остался физический G30 из #17. На стоянке в P с тестовым пакетом, полученным из указанного SHA, записать версию renderer из hello/status, выбрать Concept, дождаться обеих шкал, открыть и закрыть штатный список музыки, переключить M Dials → Concept → Off. Если пропала часть шкал, зависла тема, приложение перезапустилось или не вернулся BMW, оставить Off и сверить строки panel concept, refused, stalled и Returning to BMW со временем события. Номер 1.3.19 без SHA не идентифицирует тестовую сборку. На машине ветка не проверена.

Штатное скрытие при выборе музыки сохранено. Физический FPS и выдача DCC неизвестны. Не путать отсутствие выборки с OFF. Следующий шаг по круизу при наличии фото Done — apps/jitters_cruise/sources.js describe(). Исторические команды ниже не использовать для текущей сборки.

### История Cruise
Прочитай §25 CLUSTER_WORKLOG.md и начало CLUSTER_IMPROVEMENT_PLAN.md.
Запусти git status -sb && git log -3 --oneline и тесты ниже.
Начни с результата Done на фото Jitters Cruise и apps/jitters_cruise/sources.js describe(). Сведения о доступности не переносить в Highway как уставку.

Ветка test/cruise-sources от c6a9bceea6775657790e29e14fe4fe01c0fe7834. Код dad6ebc1f6ae21afec0d3396888753c3aa225dd7, main 3dac0933da2e4173772b4b84aecd9c5de82b6648 содержит только отдельную утилиту вместо Grid плюс прежний JittersCluster. Не менять main далее без разрешения. SDK и каталог §0/25 остаются вне git.
```sh
R="$(cd ../.cluster-research && pwd)"
D="$(mktemp -d "$R/ccfinal.XXXX")"
git archive dad6ebc1f6ae21afec0d3396888753c3aa225dd7 | tar -x -C "$D"
cd "$D"
ln -s "$R/inputs/oap-sdk" oap-sdk
export MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" BENCH_DATA="$D/data"
mkdir -p "$BENCH_DATA"
python3 kit/tools/build.py jitters_cruise
python3 bench/cruise-catalog.py "$MGU_SOMEIP_CATALOG" dist/jitters_cruise/source/manifest.json
find dist/jitters_cruise/source/javascript -name '*.js' -print0 | xargs -0 -P4 -n1 "$R/node8" --check
"$R/node8" bench/cruise-sources.js
"$R/node8" bench/cruise-sources.js real
```
На стоянке в P, MGU Store main, Jitters Cruise 1.0.0 → Start check in P → подождать Done через 40 секунд. Фото всех строк. R чтение, N уведомление, lost или * провайдер пропал, cfg нет конфигурации, err ошибка прокси, idle доступен без сообщений, X/S получены XAD/Speed. Показан последний полученный образец за сеанс. OFF с R или N подтверждает передачу. Отсутствие уведомлений на стоянке не исключает их в других режимах. Не просить включать круиз в движении. Grid снят с публикации, владельцу не нужен. Ниже исторические команды, к текущей ветке не применять.

Прочитай §24 CLUSTER_WORKLOG.md и начало CLUSTER_IMPROVEMENT_PLAN.md.
Запусти git status -sb && git log -3 --oneline && node bench/dds-recovery.js.
Начни с shared/cruise.js summary() и kit/runtime/signals.js watch(). Музыка отложена по решению владельца.

Ветка test/highway-dds2 от c6a9bceea6775657790e29e14fe4fe01c0fe7834. Проверенный код c0dff3b39f637988aaba28baf1650f89c9d2579a, Jitters TEST 1.3.24. Не менять main без отдельного разрешения. Владелец устанавливает только из main. Не ставить автоматически. В P, Grid и основной JittersCluster Off, в TEST выбрать Highway, через 40 с Settings → Log → Cruise, зафиксировать только строки cruise DDS2. Вернуться через Off в TEST. Включать круиз в движении для этого теста не нужно.

SDK из x_call 4.25.3 и каталог §0/16 вне git. Воспроизведение из корня этой ветки
```sh
R="$(cd ../.cluster-research && pwd)"
D="$(mktemp -d "$R/cc24.XXXX")"
git archive HEAD | tar -x -C "$D"
cd "$D"
ln -s "$R/inputs/oap-sdk" oap-sdk
export MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" BENCH_NODE="$R/node8" BENCH_APP=jitters_test BENCH_PORT=18968
python3 kit/tools/build.py jitters_test
"$BENCH_NODE" bench/dds-recovery.js
"$BENCH_NODE" bench/signals-order.js
node bench/cruise.js && node bench/coexist.js
export BENCH_STAGE="$D/dist/jitters_test" BENCH_DATA="$D/data" SCREEN_DIR="$D/data"
node bench/server.js jitters_test > "$D/feed.log" 2>&1 &
pid=$!
sleep 2
node bench/highway-feed.js
grep 'cruise DDS2' "$D/feed.log"
kill "$pid"
```
Для bench/windows.js отдельный запуск с новым BENCH_DATA. Если provider unavailable, проверить доступность DDS2 и генерацию OAP на установленной версии, не подставлять скорость движения или лимит за уставку. При read failed проверить права и декодирование. Реальное наличие сигнала не установлено.

## Архивный контекст до §24, диагностические работы Grid остановлены
Прочитай §23 CLUSTER_WORKLOG.md и начало CLUSTER_IMPROVEMENT_PLAN.md.
Запусти git status -sb && git log -3 --oneline и node bench/grid-probe.js.
Начни с apps/jitters_grid/probe.js sample() и main.js обработчика layer. Отделить target от наличия строки 203 и учитывать время переходов относительно 202. Повтор Grid 1.2.0 не нужен.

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
