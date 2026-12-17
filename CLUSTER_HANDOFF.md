Прочитай начало CLUSTER_IMPROVEMENT_PLAN.md и §17 CLUSTER_WORKLOG.md.
Запусти git status -sb && git log -3 --oneline, затем python3 ../.cluster-research/fit.py при наличии локальной оцифровки.
Начни в shared/hud.js _nativeList с проверки target и владельцев panel. Геометрия X3 x1200 y80 w656 h540, одновременность сцен на машине неизвестна.

Фото получены. §16 и команды Grid ниже только для воспроизведения калибровки. Не публиковать личные материалы.
## Статус
Только test/native-media-windows. Не трогать main, базовую 1.3.19, FPS, круиз, renderer и штатный канал MGU Store. База 8a354fa4ca9bec05ff62cb93f607034153508382. Проверенная реализация [6711cb42c8af1983e30f51f14580991953b0e7d4](https://github.com/Jitters0/JittersCluster/tree/6711cb42c8af1983e30f51f14580991953b0e7d4), Jitters Grid 1.0.0 / jitters_grid / JCG1. Отдельное приложение без автозапуска. Один слой RGBA на panel, только при нулевой скорости и ручном нажатии. Само положение P не читается. Запрос скорости каждые 2 с, пока запущено приложение. После фото утилиту можно удалить. USB содержит только Grid. SHA256 и результаты в §16. Не устанавливать автоматически.

## Воспроизведение из корня
В ../.cluster-research/inputs взять SDK из x_call 4.25.3 и каталог someip-interfaces по хешам §0 и §16. Пути ниже для этой сессии. MGU Store на 83185d5a3143f6ea28a81d9814ce6660f49b25db. Не переносить артефакты или SDK в git.

```sh
R="$(cd ../.cluster-research && pwd)"
D="$(mktemp -d "$R/photo.XXXXXX")"
git archive 6711cb42c8af1983e30f51f14580991953b0e7d4 | tar -x -C "$D"
cd "$D"
ln -s "$R/inputs/oap-sdk" oap-sdk
MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" python3 kit/tools/build.py jitters_grid
mkdir usb
node "$R/mgu-store/deploy/mgu-install.js" usb-repo usb dist/jitters_grid@1.0.0.tgz
(cd usb && zip -0 -r ../Grid-USB.zip mgu-repo)
unzip -t Grid-USB.zip
export BENCH_NODE="$R/node8" BENCH_PORT=18685 BENCH_STAGE="$D/dist/jitters_grid" BENCH_DATA="$D/data"
node bench/server.js jitters_grid &
pid=$!
sleep 2
node bench/grid.js timeout
kill "$pid"
```

Системный node 24, приложение v8.16.2. Не отдавать сборки BENCH_STUB. Для проверки отказа памяти перезапустить server с BENCH_PIXEL_MIB=1 и запустить node bench/grid.js refused. Для режима без новых capabilities установить BENCH_RENDERER=old на сервере и запустить node bench/grid.js. Список и Check Control в тесте синтетические, штатное содержимое не моделируется.

## Один замер на BMW
Машина стоит, селектор P. На USB в корне mgu-repo. Через MGU Store установить Jitters Grid 1.0.0. Выключить Change with the drive mode и выбрать Off в JittersCluster, выключить другие темы. В Grid нажать Show grid for 2 minutes, правым колёсиком открыть список. Снять всю приборку прямо, чтобы были видны границы окна и метки вокруг. Если список и разметка исключают друг друга, снять два кадра с одной неподвижной точки. При пропаже штатных элементов сразу Hide grid. После фото Hide grid, проверить штатную панель, вернуть прежнюю тему и настройки. Не тестировать в движении.

## Следующая работа
Фото пока нет. Голубые числа задают X, жёлтые Y. Центры крестиков через 100 px, точки через 50 px. По перспективе снимка оценить границы, остаточную ошибку на других метках и пересечения с rev, rev_n, oilg в apps/jitters_cluster/hud/layouts/m5.json. Не брать прямоугольник Check Control. До замера оставить штатный fallback. Место звонка по словам владельца совпадает, событие KOMBI не установлено. Не считать HUD 0x321 или метаданные трека подтверждением открытия. Реальный hello и совместное отображение на X3 не проверены.
