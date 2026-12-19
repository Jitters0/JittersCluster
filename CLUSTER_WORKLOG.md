## 0 · 2026-12-17 · test/cluster-render-30fps · вход 5683ba6e756f36d63404d714bf66eda8ad2b2d43
Гипотеза — достаточно штатного bench. git clone https://github.com/Jitters0/JittersCluster.git JittersCluster, git remote -v origin тот же HTTPS fetch/push, git status --short пуст, origin/HEAD main 1.3.18, git switch -c test/cluster-render-30fps. node bench/server.js (Node 24.22.3), curl localhost:8078/ и /scene → HTML, panel 1920x660, dist/jitters_cluster@1.3.18.tgz с BENCH_STUB, не распространять. node tools/shader_budget.js --all → exit 0. Базовый запуск пройден. Откатов нет.
В ../.cluster-research/inputs SHA256 someip-interfaces.json 645b929b273197df927dd45d958e82c823a3f1f843f71587baaba03c205c74e4 (схемы), x_call 4.25.3 3ac18809c37880ac70470cba3192bdb6fb0fe03289504098a395323ec42de0e7. tar xOf 2*.tgz javascript/app.js >app.js, node kit/tools/extract_sdk.js ../.cluster-research/inputs/app.js ../.cluster-research/inputs/oap-sdk → 0.0.0-extracted, 126 modules. Других вложений нет.
git clone --depth 1 из github.com — robertnisipeanu/idrive-apps 3572d196f8611b1d7f7c93e852e3ca80c15d8546 (cluster-render 0.9.7), robertnisipeanu/mgu-store 83185d5a3143f6ea28a81d9814ce6660f49b25db, cauliflowermossgrape/idrive7-apps 24afb6465027f4b4cb342251ae7ae306c8643086. Установленные версии неизвестны.
curl -fsSL https://github.com/sl0w-apps/gs-apps/releases/download/v1.0.30/{gs_dash%400.116.1,gs_music%400.25.1}.tgz (отдельно -o), sha256sum совпал с /repos/sl0w-apps/gs-apps/releases/tags/v1.0.30 assets.digest соответственно 9d26d138f0adc3b1e7c8e13a7a028d375cd2057cefde97c10ad432be1e0e9e3b и f6e0a8ed4e98110b72e3f9b95e68a26ca527e90f183a567391596c1df9ce341d. tar -tzf → 197/58 JS. Только статическое чтение. Следом baseline.

## 1 · 2026-12-17 · test/cluster-render-30fps · вход f86f43c911ad77ee1ba8191924d902fa0b6605eb
Гипотеза — сокет и работа вне тика. Новые bench/trace.js, run-app.js, replay.js. BENCH_TRACE=/tmp/ticks node bench/server.js затем node bench/replay.js /tmp/ticks (Node 24, fresh bench, Fast, 3 s settle, 6 s 20 Hz с пропуском 500 ms и burst, /drop-sockets + 2.6 s). ms/gap p50,p95,p99,max. msg/writes на тик, flushHz = Node _write/_writev в секунду, не native. events за весь цикл false writes/drain/rebuild/connect включая начальные, layers включая assets. Zeiger знаменатель его основной тик, трафик всего процесса. В первом прогоне drop только родителя, затем добавлен дочерний клиент. Отказов в логе 0.
m5 {"ticks":152,"ms":[1.821,6.455,13.114,24.963],"gap":[34.044,74.518,94.104,95.747],"long":55,"msg":7.68,"writes":7.68,"Bps":457045,"flushHz":195,"peak":0,"rssMiB":167,"events":[188,25,4,10],"layers":31}
alpina {"ticks":151,"ms":[0.738,1.896,3.044,5.144],"gap":[34.298,72.176,80.449,89.095],"long":60,"msg":2.17,"writes":2.17,"Bps":194120,"flushHz":55,"peak":0,"rssMiB":250,"events":[127,15,2,5],"layers":19}
highway {"ticks":163,"ms":[0.475,1.389,3.201,4.257],"gap":[33.697,67.751,77.459,87.401],"long":55,"msg":0.6,"writes":0.6,"Bps":27680,"flushHz":16,"peak":0,"rssMiB":250,"events":[76,12,2,5],"layers":31}
vector {"ticks":157,"ms":[0.798,2.75,4.814,5.211],"gap":[33.676,70.978,90.693,95.064],"long":49,"msg":1.09,"writes":1.09,"Bps":501672,"flushHz":29,"peak":0,"rssMiB":250,"events":[78,14,2,5],"layers":22}
z_corsa {"ticks":100,"ms":[0.306,0.923,1.21,2.403],"gap":[50.469,99.97,149.631,149.631],"long":79,"msg":8.34,"writes":2.53,"Bps":10621,"flushHz":42,"peak":3319,"rssMiB":252,"events":[166,6,3,9],"layers":58}
BENCH_CLOSED=1 тот же запуск с m5:
m5 {"ticks":182,"ms":[1.427,3.754,5.583,6.776],"gap":[33.026,34.348,34.939,46.803],"long":0,"msg":8.01,"writes":8.01,"Bps":477755,"flushHz":243,"peak":0,"rssMiB":98,"events":[265,31,3,10],"layers":31}
Все темы при открытом MAIN ограничивает общий JS loop (лог 46–50 ms/software frame 10 Hz), M Dials ещё 7.68 записей/тик, Vector много пикселей, Highway мало записей, у Corsa отдельная частота. Нет основания добавлять пул. Карта и ссылки в PLAN. git show 4520009 и 5683ba6 подтверждают выключение prediction и bump. #17 исходное сообщение упоминает обе темы, версию не доказывает. Откатов нет. Далее отказ, reconnect и штатные окна.

## 2 · 2026-12-17 · test/cluster-render-30fps · вход 4b082c2b70d5f1aa5fe9daac32191ef58d984c24
Гипотеза — частичная загрузка оставляет маску. BENCH_PIXEL_MIB=4 node bench/server.js с m5, curl localhost:8078/scene до → 20 объектов при отказах. Первую попытку drop заменил закрытием своих соединений (отказанные refs давали no such layer). После → [], без цикла. shared/hud.js _panelFailed, _cancelCurtain, _wireClientEvents, _stockWindow, app.json keepStrip по умолчанию. Сброс частичной сцены при disconnect, новая после ready. При выборе Off отменяется pending. Не дублируем целую сцену при 11/16 MiB, loader до settle только при переходе, нет гарантии непрерывного физического кадра. Zeiger сохраняет собственный hold (_rebuildInner).
node bench/windows.js low с лимитом 4, node bench/windows.js new на обычном и node bench/windows.js old с BENCH_RENDERER=old → три OK (первый shell wrapper без export R повторён с корректным путём). Быстрая смена, нет видимых слоёв вне panel/ниже y660 в M Dials, Off, CCM 123 через run-app, /cuts из bench/server.js, drop-sockets, восстановление. Cutout проверен по протоколу, не графически. Физические HUD, карта и watchdog неизвестны. Далее pacing.

## 3 · 2026-12-17 · test/cluster-render-30fps · вход db359840aeca22eb52e7c929a6617896845c01a9
Гипотеза §1 подтверждена A/B. BENCH_TRACE=/tmp/ticks BENCH_FAKE_RESET=accepted node bench/server.js, keepStrip false как в §1, node bench/replay.js /tmp/ticks m5 после группировки + gallery:
m5 {"ticks":179,"ms":[1.41,3.206,5.739,8.365],"gap":[33.009,34.653,65.055,87.319],"long":2,"msg":7.5,"writes":2.87,"Bps":467829,"flushHz":86,"peak":73653,"rssMiB":127,"events":[108,23,2,9],"layers":31}
Затем ограничен путь M Dials и устранена утечка. node bench/motion.js на dist после сборки — OK. На 0→1→0.15→0.8, паузе и развороте максимум шага raw 1, JS 0.47143 за 33 ms, _su ключи в границах и snap убирает animation. _smoothRpm обратное время, unknown, 10000 blocked updates, 1000 замен frame → один pending и id 1000 после pump, status не потерян, uncork даже при throw. Без новых потоков и без изменения глобального пресета. bench POST /signals manual speed 0 rpm 800, через 2 s POST /restart-cluster ТОЛЬКО c fake accepted, через 26 s status. До 25 слоёв + 12 assets 13.5 MiB, после restartCluster clear replay 25 + 6 11.0 MiB. Нет реального reset. Не добавлял кэш фона. Границы — Node stream, отсутствие физического FPS, повтор пяти тем в §6. Далее музыка.

## 4 · 2026-12-17 · test/cluster-render-30fps · вход 0a93856fcbf122c4afa4fdbb4f94cafbd60a40ed
Статика G’s Dash 0.116.1 / Music 0.25.1 через tarfile.extractfile. package/manifest.json:140/137 MediaPlayer, далее package/javascript/app.js:7 → gs_product_main.js. Dash music.js:80–96, Music gs_product_main.js:210–215 → car_player.js:36–40,149–161 watch currentItemMetadata/currentItemTime/playerState → feed → asPlayback. Dash manifest:188 body.Light, gs_product_main.js:868–900 IndicatorSteeringColumn → bc_button.js:3 BcButton/Stepper → cluster_source.js:3 выбор источника. kit/renderd.js:308 CCU центрального экрана. В полном поиске нет цепочки штатного правого колеса/окна KOMBI, совпадений 1000351 или HmiMediaState. Не копировал код.
Гипотеза по описанию владельца — UI вернулся слишком рано. shared/hud.js _nativeList локальный status раз в 250 ms при активной теме, пропуск blocked, при подтверждении снимает свои слои до исчезновения + 1 s защиты от дребезга. Без стороннего cutout и без отправки команд. Убрал сырые metadata из логов, игнорирую прогресс другого трека. node bench/server.js затем node bench/media.js → off/m5/vector/highway OK, синтетический slot, A/B/C, быстрое повторное открытие и disconnect, /scene и /cuts. Откатов нет. На старом status без slot и для звонков надёжного признака нет, использовать Off. Bluetooth/CarPlay, G01, scroll/confirm/next/prev, физическая читаемость и число команд не эмулируются. Далее DDS2.

## 5 · 2026-12-17 · test/cluster-render-30fps · вход f973a17b6fcc538861d674f37cc7e299e027edee
Полный статический поиск Dash 0.116.1: package/javascript/kit/car.js:187 Vehicle2.statusCarSpeed2.speedVehicleCentreOfGravity, look_pixel2.js:124 игровое CRUISE, skin_core.js:103–111 геометрия. Не нашёл чтения уставки, статуса круиза и выбранной ступени. idrive7-apps apps/live_data/signals.js:139–141 использует DDS для передачи. x_call source/src/someip/someipBuilders.js вызывает buildProxy/init. Доступность сервиса на G01 не следует из каталога.
До — shared/cruise.js эвристика принимала displayedValueSpeed и unknown active, старые поля освежались вместе. Теперь watch только DDS2:1 rs, kit/runtime/signals.js poll 5000 ms, отбрасывание опоздавшего getter, потеря availability сразу очищает, таймаут 10 s monotonic. OFF/null/unknown, неполное сообщение и stale скрываются, demo не подставляет 130. Отдельные поля XAD не используются. _token, _raw, _update без glide для колец. tools/gen_highway.py → highway.json cc_* / ccm_*; вместо графических bars надпись ACC 1–4. node bench/cruise.js и node bench/signals-order.js OK, numeric/string, 60 mph ↔ 96.56064, OFF, STANDBY, ACTIVE, OVERRIDE, SLD/HDC, stale и reconnect. Первые тёмные подписи осветлил в hud_themes.js и генераторе.
node bench/fake-waze.js /tmp/wz и WAZE_STATUS=/tmp/wz/status.json WAZE_CTL=/tmp/wz/ctl.sock BENCH_HOST_LAYERS=1 node bench/server.js. POST /setting mapInTheme true, /signals mode manual values.cruise {set:60,mph:true,active:1} затем {set:60,mph:true,dist:4,state:"OVERRIDE"} и null. На /?only=1&clean=1&car=0 Chromium SwiftShader проверены 60 CRUISE ACTIVE MPH зелёный, ACC 4 OVERRIDE серый, пусто для OFF. Слева при hosted 1 и в центре без карты. Это модель карты и окна. Не доказано, что BMW даёт DDS2, нет AppManagement.js для финальной генерации ACL. Далее пакет и стресс.

## 6 · 2026-12-17 · test/cluster-render-30fps · вход b965e83
Гипотеза — отдельный пакет обнаружится как дополнительное приложение. 785367d git mv apps/jitters_cluster apps/jitters_test и правка путей bench/tools, app.json id jitters_test, JCT1 1.3.19, autostart false, Off, byMode false, demo off, keepStrip true. 6497156767a03ec0855b0e6cbef21272e81d47a8 разносит heartbeat screen.js и z_screen.js, _layoutName уступает свежему cluster.json основной программы (проверка раз в 2 s, срок 7 s, только если файл доступен), меняет default ID scripts/deploy.sh, добавляет bench/browser_probe.py и coexist.js. Ничего не установлено. Выбран отдельный ID рядом с 1.3.18. Файлы SDK и архивы исключены из Git.
[Store sources.js](https://github.com/robertnisipeanu/mgu-store/blob/83185d5a3143f6ea28a81d9814ce6660f49b25db/native/mgu-updater/js/sources.js#L1757) channel branch:test/cluster-render-30fps на SHA ветки, source из main не менять. [catalog.js plan](https://github.com/robertnisipeanu/mgu-store/blob/83185d5a3143f6ea28a81d9814ce6660f49b25db/native/mgu-updater/js/catalog.js#L245) сравнивает id и version. Выполнил repoCatalog с локальными readFile/readdir и catalog.plan для установленного jitters_cluster 1.3.18 → jitters_test 1.3.19 available, skipped []. [Формат](https://github.com/robertnisipeanu/mgu-store/blob/83185d5a3143f6ea28a81d9814ce6660f49b25db/deploy/unit/mgu-deploy.js#L3474) x.y.z. Стандартный mgu-repo.json совпадает по python, args, sdk и output с [idrive7-apps](https://github.com/cauliflowermossgrape/idrive7-apps/blob/24afb6465027f4b4cb342251ae7ae306c8643086/mgu-repo.json#L7). Сборка из git archive, команды в HANDOFF. Первый usb-repo без папки назначения отказал, mkdir usb и повтор прошли. USB schema 2, один tgz 20170594 байт, SHA256 f41361bd095c0b9d2b6c7986236cbe979f38ccadd7db8595ae24d664fb5b3d3f. zip -0 -r Jitters-Test-1.3.19-6497156-USB.zip mgu-repo, unzip -t OK, SHA256 c7c3e0e297adf310f5d68543d3228abe0f5c3b2a6b353f433abab088cfd7175f. 162 tar entries, все файлы совпали побайтно с повторно собранным dist/jitters_test/source на стенде с реальным SDK и каталогом. Нет BENCH_STUB, проверены UUID приложения 8db8de07-5634-50a4-9c97-26f9919e493c, string/resource UUID отличаются от main. manifest.json HMI_CID rs, DDS2 1 rs. ACL создаёт MainApp на машине.
Node 8.16.2 linux x64 из nodejs.org/dist/v8.16.2, sha256sum -c SHASUMS256 (строка tar.xz) OK, node8 --check всех JS source/javascript OK. Запуск сервером Node 24.22.3, приложение BENCH_NODE=.../node8 через hu-stub. node bench/coexist.js, motion.js, cruise.js, signals-order.js, node tools/shader_budget.js --all OK. Остаются геометрические предупреждения visible.js (в том числе Corsa speed_line возле gear box, range_b в strip при keepStrip false). Не считать их проверкой физической видимости.
На 785367d с keepStrip true, после windows.js new и media.js, SECONDS_PER_THEME=60 node bench/replay.js /tmp/jc-ticks m5 и ещё три цикла с drop:
m5 {"ticks":1763,"ms":[2.139,5.766,10.029,54.769],"gap":[33.005,35.354,79.449,112.688],"long":38,"msg":7.52,"writes":3.03,"Bps":449257,"flushHz":89,"peak":0,"rssMiB":134,"events":[626,588,2,5],"layers":28}
m5 {"ticks":175,"ms":[2.381,7.235,20.87,44.217],"gap":[33.01,35.542,77.735,98.992],"long":4,"msg":7.49,"writes":3.05,"Bps":442394,"flushHz":89,"peak":0,"rssMiB":133,"events":[135,88,1,5],"layers":28}
m5 {"ticks":172,"ms":[2.073,9.536,23.146,45.833],"gap":[33.013,38.668,79.267,150.9],"long":6,"msg":7.53,"writes":3.03,"Bps":443041,"flushHz":87,"peak":0,"rssMiB":133,"events":[115,77,1,5],"layers":28}
m5 {"ticks":175,"ms":[2.059,7.685,21.805,23.414],"gap":[32.995,36.026,98.123,139.666],"long":4,"msg":7.53,"writes":3.05,"Bps":443950,"flushHz":89,"peak":0,"rssMiB":134,"events":[164,79,1,5],"layers":28}
Затем на 6497156 с точным содержимым пакета и keepStrip true, node bench/windows.js new && node bench/media.js && node bench/replay.js /tmp/jc-ticks m5 z_corsa m5:
windows OK
off OK
m5 OK
vector OK
highway OK
m5 {"ticks":176,"ms":[2.654,6.445,10.99,20.254],"gap":[33.004,35.147,85.075,101.28],"long":3,"msg":7.59,"writes":3.05,"Bps":451591,"flushHz":89,"peak":0,"rssMiB":128,"events":[175,90,2,5],"layers":28}
z_corsa {"ticks":116,"ms":[0.345,0.834,3.011,4.442],"gap":[50.772,51.802,78.384,94.726],"long":108,"msg":9.16,"writes":3.44,"Bps":12242,"flushHz":67,"peak":0,"rssMiB":130,"events":[284,40,4,13],"layers":45}
m5 {"ticks":179,"ms":[1.938,6.614,10.029,14.836],"gap":[33.004,34.492,53.212,112.529],"long":2,"msg":7.54,"writes":3.08,"Bps":448780,"flushHz":92,"peak":0,"rssMiB":131,"events":[169,84,4,9],"layers":28}
Значение peak 0 для Node 8 не доказательство нулевой очереди (writableLength недоступна). RSS в конце трёх повторов 133/133/134 MiB. За минуту 1763 тика, не 1763 физических кадра. На штатном пресете Balanced сохраняется 80 ms.
Node 24, Fast, keepStrip false для сравнения с §1, node bench/replay.js /tmp/jc-ticks:
m5 {"ticks":177,"ms":[1.764,6.47,10.268,16.155],"gap":[33.028,34.904,61.637,109.198],"long":3,"msg":7.52,"writes":2.99,"Bps":461667,"flushHz":88,"peak":73653,"rssMiB":130,"events":[98,14,1,5],"layers":31}
alpina {"ticks":180,"ms":[0.564,2.127,5.342,5.343],"gap":[32.977,34.582,64.19,67.901],"long":3,"msg":2.3,"writes":1.31,"Bps":205006,"flushHz":39,"peak":59883,"rssMiB":151,"events":[117,16,2,5],"layers":19}
highway {"ticks":180,"ms":[0.43,1.512,3.83,6.384],"gap":[33.005,34.223,65.662,74.184],"long":2,"msg":0.78,"writes":0.77,"Bps":30463,"flushHz":23,"peak":22603,"rssMiB":174,"events":[71,12,2,5],"layers":31}
vector {"ticks":179,"ms":[0.696,2.884,10.762,11.328],"gap":[32.953,34.691,68.167,98.196],"long":3,"msg":1.28,"writes":1.28,"Bps":487282,"flushHz":38,"peak":164399,"rssMiB":179,"events":[91,35,2,5],"layers":22}
z_corsa {"ticks":106,"ms":[0.312,1.615,13.367,43.312],"gap":[50.333,101.154,131.178,194.08],"long":70,"msg":10.01,"writes":3.45,"Bps":12745,"flushHz":61,"peak":3653,"rssMiB":189,"events":[536,14,6,13],"layers":51}
Параллельно части первого прогона собирался архив. Из-за длинного хвоста Corsa повторил без сборки:
m5 {"ticks":181,"ms":[1.641,3.468,5.155,5.211],"gap":[33.054,34.407,60.419,65.489],"long":3,"msg":7.66,"writes":3.05,"Bps":470543,"flushHz":92,"peak":73745,"rssMiB":123,"events":[96,12,1,5],"layers":31}
alpina {"ticks":179,"ms":[0.551,2.474,4.282,4.932],"gap":[32.989,34.036,68.744,100.273],"long":2,"msg":2.27,"writes":1.28,"Bps":198901,"flushHz":38,"peak":59883,"rssMiB":163,"events":[116,15,2,5],"layers":19}
highway {"ticks":181,"ms":[0.435,1.241,8.57,11.252],"gap":[32.971,34.592,60.367,62.975],"long":4,"msg":0.77,"writes":0.76,"Bps":30457,"flushHz":23,"peak":22603,"rssMiB":175,"events":[90,11,2,5],"layers":31}
vector {"ticks":179,"ms":[0.627,2.073,4.217,5.995],"gap":[32.962,34.449,70.204,85.139],"long":3,"msg":1.29,"writes":1.28,"Bps":524365,"flushHz":38,"peak":165707,"rssMiB":185,"events":[84,33,2,5],"layers":22}
z_corsa {"ticks":117,"ms":[0.307,2.212,3.489,4.195],"gap":[50.241,51.792,74.053,141.145],"long":76,"msg":9.83,"writes":3.49,"Bps":13671,"flushHz":68,"peak":3314,"rssMiB":193,"events":[443,15,6,13],"layers":51}

| Тема | JS тиков за 6 s до → повтор | p95 интервала ms | >50 ms | writes/tick |
|---|---:|---:|---:|---:|
| M Dials |152 → 181|74.52 → 34.41|55 → 3|7.68 → 3.05|
| Alpina |151 → 179|72.18 → 34.04|60 → 2|2.17 → 1.28|
| Highway |163 → 181|67.75 → 34.59|55 → 4|0.60 → 0.76|
| Vector |157 → 179|70.98 → 34.45|49 → 3|1.09 → 1.28|
| Corsa |100 → 117|99.97 → 51.79|79 → 76|2.53 → 3.49|

Цена локального status (4 запроса в секунду, не SOME/IP) заметна на лёгких темах. Изменился и объём динамических данных. Отказы в обычных логах не отмечены. Corsa имеет период 50 ms плюс собственный needle timer, поэтому даже малая погрешность даёт >50 ms. При reconnect теперь обрываются и его сокеты. Суммарные false writes за цикл включают всю регистрацию, один drain может закрыть несколько. Сообщения и байты агрегируются между вызовами через trace.js, пауза входа 500 ms не означает сброс последнего значения в car.js. Записи, приходящиеся на rebuild и границы интервала, отражаются в соседней выборке. Итоговые хвосты остаются, стабильные 30 видимых FPS не достигнуты на доступном окне.
python3 bench/browser_probe.py, Chromium, 1920×720 SwiftShader на облачных 2 CPU, 10 s ручной треугольник M Dials. На git archive f86f43c с BENCH_PORT=8079 0.92 перерисовки canvas/s, p50/p95/max 1031.2/1287.2/1381.9 ms. На 6497156 порт 8078 1.27/s, 833.9/954.5/1129.1 ms. Измерение начала компоновок в page.html через clearRect, не scanout, далеко от цели. Разные фоновые нагрузки, в частности старт другого bench при первом прогоне, не приписывать прирост целиком коду. Нативный upload/flush не измерен.
git remote -v и git branch --show-current проверены, git push -u origin HEAD:refs/heads/test/cluster-render-30fps прошёл. git ls-remote --heads origin main test/cluster-render-30fps подтвердил исходный main и 6497156 перед финальным отчётом. Никаких PR, релизов, тэгов, firmware или установок. Следующая проверка по HANDOFF требует BMW или пассивных данных, в облаке недоступных.

## §7 • 2026-12-17 • test/cluster-render-30fps • a13a497a8b1e22000f6eaff2fd6acac2be404ff5
Гипотеза владельца — на старых версиях до появления темы могло проходить 30–40 с. Добавлены bench/startup.js и метки в bench/server.js (startApp, onJson, onFrame). Использованы существующие hu-stub и run-app, чистые настройки M Dials Fast, штатная полоса, без смены по режиму. Новый процесс с уже собранной программой, кэш Linux не сбрасывался. Для каждого из двух dist из §6 запускать из корня
```sh
for f in baseline/dist/jitters_cluster candidate-tree/dist/jitters_test; do
  for c in 0 1; do BENCH_NODE=$R/node8 BENCH_CLOSED=$c node bench/startup.js "$R/$f" m5 5; done
done
```
Медианы мс от fork до приёма hello / первого слоя темы / последнего слоя / последних первых пикселей image и asset / удаления заставки, затем максимум удаления. Node 8.16.2 под Node 24. Проверка pending через 500 мс после drop.
* 1.3.18 открыто 877 / 1411 / 1792 / 2093 / 2725, max 2830. Закрыто 610 / 968 / 1367 / 1404 / 2145, max 2758.
* 1.3.19 открыто 802 / 1470 / 1866 / 1935 / 2660, max 2968. Закрыто 754 / 1132 / 1522 / 1566 / 2316, max 2994.
Во всех 20 случаях 22 слоя и 9457688 байт, pending 0. В одном открытом 1.3.18 последние пиксели пришли через 8 мс ПОСЛЕ drop. Модель отвечает shown сразу при регистрации. Пробная обёртка process time вокруг Page.render и HudApp._rebuildInner вне клона в одном нагруженном запуске 1.3.19 показала 667 и 857 мс соответственно. [Page.start](https://github.com/Jitters0/JittersCluster/blob/a13a497/shared/page.js#L111) вызывает render синхронно даже при закрытом MAIN. Продукт не менялся, откатов нет.
[Исторический случай 1.3.12](https://github.com/Jitters0/JittersCluster/blob/5683ba6/CHANGELOG.md#L27) — тема пришла за 1,9 с, затем исчезла служба дисплея. [boot hold](https://github.com/robertnisipeanu/idrive-apps/blob/3572d196f8611b1d7f7c93e852e3ca80c15d8546/native/cluster-render/src/slots.h#L549) до 10 с, [turn cap](https://github.com/robertnisipeanu/idrive-apps/blob/3572d196f8611b1d7f7c93e852e3ca80c15d8546/native/cluster-render/src/server.cpp#L641) 30 с при очереди восстановления. Это разные условные таймеры. Причина ожидания у владельца неизвестна. Нет DCSM, реального OAP, native upload или scanout. DoD §7 выполнен для эмулятора, далее Page.start и HudApp._curtainWatch.

## §8 • 2026-12-17 • test/cluster-render-30fps • e724885
Гипотеза §7 проверена на том же Node 8. В apps/jitters_test/main.js метка входа, в shared/page.js Page.start первый кадр только в видимом MAIN после отправки темы или через 1 с ожидания, повтор при изменениях и открытии. В shared/hud.js HudApp.start, _wireClientEvents, _shownTiming, _uploading, _curtainWatch и _tickStats добавлены монотонные отметки и контроль очереди при снятии заставки. Статистика JS каждые 30 с, без полезной нагрузки сигналов. В bench/run-app.js и bench/server.js метка галереи и задержка ответа.
```sh
python3 kit/tools/build.py jitters_test
node bench/gallery.js
for c in 0 1; do BENCH_NODE=$R/node8 BENCH_CLOSED=$c node bench/startup.js dist/jitters_test m5 4; done
BENCH_NODE=$R/node8 BENCH_FIRST_HELLO_MS=30000 DETAIL=1 node bench/startup.js dist/jitters_test m5 1
```
gallery OK, 100 повторов без перерисовки, видимость, скорость и настройки обновляют страницу. В 4+4 процессах те же метки §7, открыто 232 / 601 / 952,5 / 1019 / 1852, max 2128, закрыто 288 / 691 / 1101,5 / 1139,5 / 1901,5, max 2124. По 22 слоя, pending 0. Введение искусственной задержки ответа на первый hello дало 32015 мс до drop, запрос ушёл в 351 мс, галерея в 2051 мс. Лог приложения разделил 162 мс входа, 30038 мс ожидания hello, 943 мс от начала перестройки до всех shown и опустошения локальной очереди. Это контроль чувствительности, не диагноз G01. Заставку и ограничения renderer оставили. DoD эмулятора выполнен. Далее _packFree, тестирование M Dials и стресс.

## §9 • 2026-12-17 • test/cluster-render-30fps • 87743ac
M Dials. Подтверждена двойная загрузка m5-needle на сокетах 1 и 3. В apps/jitters_test/hud/layouts/m5.json spd_n теперь на том же соединении, что rev_n, один общий ref. В shared/hud.js _art и _spriteAsset освобождают эти ресурсы при уходе, _packFree пробует более тесную упаковку надписей при keepStrip, без изменения виджетов или слоёв шейдеров. Общий порог 27000 дал 10 слоёв на одном соединении для km/h, такая упаковка отбрасывалась. Для верхних уровней уменьшил порог до 20000. Заново растеризовать фон не нужно, [запекание](https://github.com/Jitters0/JittersCluster/blob/87743ac/tools/bake_m5.js#L6) уже есть.
```sh
python3 kit/tools/build.py jitters_test
BENCH_CLOSED=1 BENCH_NODE=$R/node8 BENCH_STAGE=$PWD/dist/jitters_test BENCH_DATA=$(mktemp -d) node bench/server.js
# второе окно
node bench/stress.js variants && node bench/stress.js 51 3
node bench/gallery.js && node bench/coexist.js && node bench/motion.js && node bench/cruise.js && node bench/signals-order.js
```
В bench/server.js добавлено pending, в bench/startup.js BENCH_UNITS. Первый тест ошибочно читал часть сцены, добавлено ожидание набора слоёв в bench/stress.js. Проверено 12 сочетаний единиц, модели и полосы. С полосой US 9457688 → 8147840 байт, 22 → 26 слоёв (7+8+5+6), 2614380 → 2106912 байт листов. Metric 9548960 → 7972104 байт, 20 → 27 слоёв (8+8+6+5). Без полосы 10,7 и 10,2 МиБ. 51 тема без калибровок, 3 reconnect, тесты OK. Только геометрия и загрузка в модели, GPU-цена дополнительных слоёв не проверена.
Уточнение владельца — разрыв между шкалами и стрелками. Это меняет критерий готовности. В [Compositor::state](https://github.com/robertnisipeanu/idrive-apps/blob/3572d196f8611b1d7f7c93e852e3ca80c15d8546/native/cluster-render/src/compositor.cpp#L3533) waiting включает очередь шейдеров. _curtainWatch считает waiting готовностью, а при отключённой заставке проверки нет. Следующий P0 — синхронизировать показ M Dials и инъекция задержки стрелок.

## §10 • 2026-12-17 • test/cluster-render-30fps • 51f45c8
Уточнение владельца проверено инъекцией waiting у обоих u_ntex в bench/server.js. 1.3.19 при +3000 мс, с загрузочной анимацией — первая доступная шкала 2631, стрелка 4277 мс, без анимации 1783 и 4785 мс. Заставка считала waiting готовым. Реальное происхождение задержки события неизвестно. В upstream [постановка шейдеров в очередь](https://github.com/robertnisipeanu/idrive-apps/blob/3572d196f8611b1d7f7c93e852e3ca80c15d8546/native/cluster-render/README.md#L426) и [раздельные имена подключений](https://github.com/robertnisipeanu/idrive-apps/blob/3572d196f8611b1d7f7c93e852e3ca80c15d8546/native/cluster-render/src/server.h#L184) при recovery могут разнести готовность во времени. Защиты не изменялись.
В shared/hud.js _curtainFirst, _createSheet, _create, _rebuildInner и _shownTiming при hello render_state M Dials создаёт свои эффекты с [color_mask none](https://github.com/robertnisipeanu/idrive-apps/blob/3572d196f8611b1d7f7c93e852e3ca80c15d8546/native/cluster-render/PROTOCOL.md#L509), изображения с opacity 0. Не добавляет непрозрачную заставку. После всех shown, привязок шкал и стрелок и опустошения локальной очереди отправляет set группой на каждом сокете. Отказ или 5 с ожидания — закрывает слои, без автоповтора до выбора темы. Исправлена ошибка первой пробы, у bind ключ начинается с 0: для эффекта, поэтому проверка считала ресурсы неполными и возвращала BMW. Старый клиент с заставкой тоже ждёт shown. Без render_state и с отключённой заставкой одновременный показ не обеспечен.
```sh
python3 kit/tools/build.py jitters_test
export BENCH_NODE=$R/node8
for f in "$R/candidate-tree/dist/jitters_test" dist/jitters_test; do
 for a in 1 0; do BENCH_LOAD_ANIM=$a BENCH_NEEDLE_MS=3000 node bench/startup.js "$f" m5 1; done
done
BENCH_RENDERER=old BENCH_NEEDLE_MS=3000 node bench/startup.js dist/jitters_test m5 1
BENCH_NEEDLE_MS=30000 BENCH_STAGE=$PWD/dist/jitters_test BENCH_DATA=$(mktemp -d) node bench/server.js
# отдельный терминал
node bench/partial.js
```
Сцену проверяют bench/startup.js, bench/partial.js и bench/stress.js, в bench/page.html учтена маска. Новый вариант +3000, оба доступны в пробе 3802 мс, без анимации 3768, старый hello с заставкой 4563. Без инъекции 730 мс. При +30000 через 5093 мс пустая панель приложения, все 134 пробы ожидания прозрачны. Проверено до уточнения сообщения тайм-аута, повтор в интеграции. Разрешение наблюдения около 10 мс, браузер, нативный flush и разные сокеты не гарантируют единого кадра. Время снятия старой заставки оценивается по drop, её fade начинается раньше. Далее интеграция.

## §11 • 2026-12-17 • test/cluster-render-30fps • a24ccbd → 0e4f8eacb2bc20008696a901bcc31fae07261237
Гипотеза — установочный пакет сохраняет эффект раздельной подготовки и общего показа. Продуктовые изменения этого этапа — apps/jitters_test/app.json версия 1.3.20, [Cruise.summary](https://github.com/Jitters0/JittersCluster/blob/0e4f8ea/shared/cruise.js#L46) и [интервалы в HudApp](https://github.com/Jitters0/JittersCluster/blob/0e4f8ea/shared/hud.js#L4580) с раздельным признаком ожидания, пропажи, устаревания и валидности DDS2 на Highway. Новых подписок и действий нет. Тестовые изменения — bench/README.md, stress.js, cruise.js, media.js, отдельно needle-hour.js и heap-probe.js. Сборка в новом каталоге вне клона. В командах R — абсолютный путь к .cluster-research по §0.
```sh
sha=0e4f8eacb2bc20008696a901bcc31fae07261237
mkdir "$R/test20"
git archive "$sha" | tar -x -C "$R/test20"
cd "$R/test20"
ln -s "$R/inputs/oap-sdk" oap-sdk
MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" python3 kit/tools/build.py jitters_test
find dist/jitters_test/source/javascript -name '*.js' -print0 | xargs -0 -n1 "$R/node8" --check
mkdir usb20
node "$R/mgu-store/deploy/mgu-install.js" usb-repo usb20 dist/jitters_test@1.3.20.tgz
(cd usb20 && zip -q -0 -r "$R/Jitters-Test-1.3.20-0e4f8ea-USB.zip" mgu-repo)
unzip -t "$R/Jitters-Test-1.3.20-0e4f8ea-USB.zip"
sha256sum dist/jitters_test@1.3.20.tgz "$R/Jitters-Test-1.3.20-0e4f8ea-USB.zip"
```
89 JS-файлов прошли Node 8.16.2 --check. Проверки через штатные repoCatalog и catalog.plan MGU Store, см. §6, статус available для jitters_test 1.3.20 рядом с jitters_cluster 1.3.18. У USB-каталога schema 2, одна запись. Python tarfile сравнил каждый файл пакета с dist/jitters_test/source, SDK index.js совпал с извлечённым из x_call, BENCH_STUB отсутствует, 3 UUID отличны от основной версии. unzip -t OK. SHA256 tgz bc4404f4cd6bd7f6a8bcf7fe2d6b7c6549dddd9e70788302ee3122083d62725b, ZIP 947bf5582948c81870d6a9d9cae4dc416cc473594045fb7ce063d6c5d6d64ffb.
```sh
export BENCH_NODE=$R/node8
for c in 0 1; do BENCH_CLOSED=$c node bench/startup.js dist/jitters_test m5 5; done
BENCH_UNITS=metric node bench/startup.js dist/jitters_test m5 3
BENCH_NEEDLE_MS=3000 node bench/startup.js dist/jitters_test m5 1
node bench/coexist.js && node bench/gallery.js && node bench/motion.js && node bench/cruise.js && node bench/signals-order.js
node tools/shader_budget.js --all
```
Медианы мс от fork. Прежнее приглашение открыть тему исключено, в настройках уже сохранена M Dials. Компиляция на ПК, запуск MGU, BMW SDK, реальная сеть и дисплей не входят. Источник live-стенда по умолчанию — симулятор demo. На автомобиле приложение установится в Off.
| режим | N | hello запрос | первый слой | последний слой | первые пиксели всех текстур | обе шкалы и стрелки доступны | max |
|---|---:|---:|---:|---:|---:|---:|---:|
| MPH, галерея открыта |5|236|442|661|732|754|937|
| MPH, закрыта |5|295|558|875|945|980|1270|
| km/h, открыта |3|211|483|768|839|860|990|
| MPH, ожидание стрелок 3000 мс |1|302|545|806|824|3822|3822|

[Наблюдатель](https://github.com/Jitters0/JittersCluster/blob/0e4f8ea/bench/server.js#L674). Наибольшая разница между первыми доступными шкалой и стрелкой 1 мс в выборках с периодом около 10 мс. Это не граница задержки на BMW. В последней строке отдельно готовность пары шкал 823 мс и стрелок 3801 мс, раскрытие в одной пробе на 3822. Повтор bench/partial.js из §10 с закрытым MAIN и задержкой 30000 мс дал 133 пробы ожидания, 24/26 shown, spd_n и rev_n в ожидании, через 5014 мс ни одного слоя тестового приложения. Искусственная задержка сигнализирует об эффекте ожидания, не устанавливает причину пауз на машине.
Проверки gallery, coexist, motion, cruise, signals-order OK. Шейдеры — no layer reaches a crash mark. 1000 переходов DDS2 с отбраковкой неполного состояния. В media.js 500 ускоренных open/close статуса 0x202 с отсечением краткого исчезновения, поверх сценария четырёх тем. node bench/needle-hour.js на собранном JS после обычной сборки — 109394 шага двух обработчиков M Dials за 3610 с модельного времени, пропуски, blocked, переход через час, 320294 вызова заглушки. Это не час настенного времени на машине, шейдер в таком тесте не выполняется.

### §11.1 • интеграция, тот же код и дата
Использовалась одна сборка из §11. Каждый процесс сервера получил свои BENCH_DATA и SCREEN_DIR, созданные вне дерева. Команды ниже для последовательного воспроизведения, в проведённом нагрузочном тесте два сервера работали параллельно на портах 18104 и 18106. Системный Node 24.22.3, приложение BENCH_NODE=$R/node8.
```sh
export BENCH_STAGE=$PWD/dist/jitters_test BENCH_NODE=$R/node8
export BENCH_PORT=18104
BENCH_CLOSED=1 BENCH_DATA=$(mktemp -d) SCREEN_DIR=$(mktemp -d) node bench/server.js
# второй терминал
export BENCH_PORT=18104
node bench/stress.js variants && node bench/stress.js 500 100
# другой сервер
export BENCH_PORT=18106
BENCH_TRACE=$R/trace20 BENCH_DATA=$(mktemp -d) SCREEN_DIR=$(mktemp -d) node bench/server.js
# второй терминал
export BENCH_PORT=18106
node bench/windows.js new && node bench/media.js
curl -sf -d '{"key":"keepStrip","value":false}' localhost:18106/setting
node bench/replay.js "$R/trace20"
curl -sf -d '{"key":"keepStrip","value":true}' localhost:18106/setting
SECONDS_PER_THEME=180 node bench/replay.js "$R/trace20" m5
```
12 сочетаний модели, единиц и полосы OK. 500 выборов с выключенной анимацией загрузки включая все 51 темы (кроме Off и двух калибровок), затем 100 обрывов M Dials с возвратом в собранную сцену и финальный Off. 0 ошибок протокола, 0 отказов и превышений 8 на проверяемых соединениях M Dials. Широкий проход по другим темам проверяет смену ссылок и получение первых изображений, не внешний вид каждого виджета. Старый hello (BENCH_RENDERER=old, node bench/windows.js old) и лимит 4 МиБ (BENCH_PIXEL_MIB=4, node bench/windows.js low) в отдельных процессах дали windows OK, отказ памяти с возвратом к BMW ожидаемый. Обычный windows OK. media.js — off, m5, vector, highway OK. У старого renderer нет подтверждённых данных слота на конкретном автомобиле.
При 500 переключениях RSS Node 8 по 30-секундным выборкам 138 → 322,5 МиБ, во время 100 переподключений 312,7 и 310,5 МиБ. Риск для малой памяти остаётся. Отдельный контроль 320 выборов на той же сборке с вынужденной сборкой мусора ТОЛЬКО в stub. Для повтора из дерева с тестами §11 использовать абсолютный путь к bench/heap-probe.js в обёртке BENCH_NODE
```sh
printf '#!/bin/sh\nexec "%s/node8" --expose-gc --require "%s/bench/heap-probe.js" "$@"\n' "$R" "$PWD" >"$R/heap-node"
chmod +x "$R/heap-node"
BENCH_CLOSED=1 BENCH_NODE=$R/heap-node BENCH_DATA=$(mktemp -d) SCREEN_DIR=$(mktemp -d) node bench/server.js
# второй терминал
node bench/stress.js 320 0
```
На перестройках №50/100/150/200/250/300 после gc RSS 139/188/184/199/180/205 МиБ, JS heap 18/18/18/19/19/19 МиБ, external 23/23/21/27/22/21 МиБ. pendingFrames 0, выборки socket.bufferSize от 0 до 6151909 байт при загрузке тем и снова 0, это неполное наблюдение. Не доказывает отсутствие утечки на BMW. В продукт принудительный GC не добавлялся.
Нагрузочные данные 180 с M Dials с полосой и открытой галереей на тех же 2 CPU, одновременно работал генератор смен тем. 4999 тиков, 27,77/с, tick p50/p95/p99/max 3,09/16,08/42,09/185,12 мс, интервалы 33,02/54,17/104,54/533,46 мс, 295 длиннее 50 мс, 2,87 записи/тик, 444007 байт/с, RSS в конце 153 МиБ. Две перестройки m5 по trace, при переходе из Corsa и при завершающем обрыве. Остальные пять вызовов _rebuildInner относятся к off. Пиковый writableLength Node 8 недоступен. Вывод при нагрузке — целевая стабильность не достигнута. Повтор без второго сервера ниже.

### §11.2 • контроль без одновременных переключений
Отдельные процессы как в §11.1, открытая галерея. Для Node 8 выставить units=metric с keepStrip=true, затем SECONDS_PER_THEME=60 node bench/replay.js "$R/park20trace" m5. Node 24 без BENCH_NODE, keepStrip=false как в §6, node bench/replay.js "$R/solo20trace" и python3 bench/browser_probe.py. Метрики tick и gap в мс p50/p95/p99/max, события по порядку blocked, drain, rebuild, connect с учётом перехода и обрыва. layers включает ресурсы, не только рисуемые слои. Первая строка Node 8, остальные Node 24.
```
m5 {"ticks":1721,"ms":[2.652,9.473,35.469,217.076],"gap":[33.012,39.939,91.776,250.608],"long":58,"msg":7.55,"writes":2.48,"Bps":449660,"flushHz":71,"peak":0,"rssMiB":100,"events":[591,554,2,7],"layers":32}
m5 {"ticks":181,"ms":[2.221,5.38,21.21,23.696],"gap":[33.008,33.981,38.935,74.192],"long":1,"msg":7.58,"writes":2.96,"Bps":466181,"flushHz":89,"peak":73577,"rssMiB":134,"events":[212,27,2,7],"layers":30}
alpina {"ticks":168,"ms":[1.015,6.83,21.523,23.508],"gap":[33.164,55.927,114.817,127.922],"long":11,"msg":2.31,"writes":1.32,"Bps":198204,"flushHz":37,"peak":59883,"rssMiB":162,"events":[111,12,2,6],"layers":13}
highway {"ticks":181,"ms":[0.587,3.084,9.786,20.977],"gap":[32.92,36.789,57.009,62.127],"long":3,"msg":0.75,"writes":0.75,"Bps":23496,"flushHz":23,"peak":22603,"rssMiB":196,"events":[65,8,2,5],"layers":25}
vector {"ticks":175,"ms":[1.022,6.051,14.096,16.919],"gap":[32.991,39.861,136.998,139.94],"long":4,"msg":1.28,"writes":1.28,"Bps":525715,"flushHz":37,"peak":164399,"rssMiB":202,"events":[49,31,2,5],"layers":16}
z_corsa {"ticks":117,"ms":[0.428,1.826,2.368,2.429],"gap":[50.374,53.95,65.329,80.07],"long":90,"msg":9.91,"writes":3.49,"Bps":13775,"flushHz":68,"peak":3322,"rssMiB":203,"events":[438,10,6,13],"layers":45}
browser canvas redraw/s 1.08 p50/p95/max ms [840, 1051.9, 1611.6]
```
В минуте Node 8 1721 обновление, 1720 интервалов. Растянутые интервалы (>50 мс) составили 3,37%. Распределение по диапазонам (левая граница исключена) — 50–60 мс 9, 60–75 мс 16, 75–100 мс 21, 100–150 мс 9, 150–200 мс 1, свыше 200 мс 2. Минимум длинных 52,00, медиана 76,91 мс. Подробный расчёт добавлен в bench/replay.js и bench/gaps.js, проверен на исходных 1721 тиках окна, без изменения приложения.
| от первого тика, с | интервал, мс | внутри _tick | до следующего вызова после выхода |
|---:|---:|---:|---:|
|1,475|250,61|217,08|33,53|
|52,503|209,43|1,30|208,13|
|5,252|173,00|3,04|169,95|

Во втором и третьем интервалах зафиксированы blocked и drain. Это совпадение, причинная связь неизвестна. В первом их нет. Время вне _tick включает плановое ожидание, другие callbacks, задержки процесса и трассировку. Для следующего эксперимента измерить задержку таймера и время работы по типу виджета (KB_PROF=1) на одинаковых входах. Физический кадр не измерен. Chromium со SwiftShader на 2 CPU показал лишь 1,08 компоновки/с, в §6 было 1,27/с. Аппаратного подтверждения 30 FPS нет.

### §11.3 • парный контроль
При назначении порта в обёртке была опечатка ERR_SOCKET_BAD_PORT, исправлено на 18113 и 18114. Запуск по очереди на Node 8.16.2, BENCH_STAGE с 1.3.19, затем с 1.3.20 два раза и снова с 1.3.19. Каждый раз новый процесс, свежая директория настроек, MAIN открыт, keepStrip true, через POST /setting units=metric. SECONDS_PER_THEME=12 node bench/replay.js "$BENCH_TRACE" m5 на каждый запуск.
```
19
m5 {"ticks":341,"ms":[3.063,9.224,21.566,29.483],"gap":[33.011,36.289,87.886,182.211],"long":12,"msg":7.63,"writes":3.16,"Bps":451382,"flushHz":90,"peak":0,"rssMiB":107,"events":[230,119,2,9],"layers":26}
20
m5 {"ticks":336,"ms":[4.89,16.512,36.457,83.563],"gap":[33.031,47.992,128.54,188.824],"long":14,"msg":7.58,"writes":2.48,"Bps":446080,"flushHz":69,"peak":0,"rssMiB":101,"events":[246,152,2,7],"layers":32}
20
m5 {"ticks":344,"ms":[3.419,9.508,16.158,54.285],"gap":[33.026,39.334,87.865,144.704],"long":12,"msg":7.57,"writes":2.52,"Bps":460606,"flushHz":72,"peak":0,"rssMiB":97,"events":[191,134,2,7],"layers":32}
19
m5 {"ticks":344,"ms":[3.141,7.915,18.716,52.357],"gap":[33.021,39.633,91.341,96.825],"long":10,"msg":7.53,"writes":3.14,"Bps":455128,"flushHz":90,"peak":0,"rssMiB":108,"events":[229,118,2,9],"layers":26}
Записей на тик стало меньше (3,14–3,16 → 2,48–2,52), но длинных интервалов в двух прогонах новой версии суммарно 26 против 22 у предыдущей. Хвосты не улучшены, один повтор p95 47,99 против 36,29 мс. Сохранил общий ресурс и более тесные листы из-за снижения памяти текстур и времени до показа. На этом коротком тесте ускорения циклической отрисовки не заявляю. Для решения по паковке на железе важны данные о времени кадра при 20 и 27 слоях, один и тот же renderer и набор входов.
DoD первичной загрузки и отказов пройден в доступной модели. Физический результат и эффективность в машине остаются открытыми. Следующие шаги и один сценарий описаны в HANDOFF. Контроль перед публикацией git remote -v, git status --short, git branch --show-current, git ls-remote --heads origin main test/cluster-render-30fps. Единственный разрешённый refspec для git push -u origin HEAD:refs/heads/test/cluster-render-30fps. main до отправки 5683ba6e756f36d63404d714bf66eda8ad2b2d43.

## §12 • 2026-12-17 • test/cluster-render-30fps • 3e6fcad → Jitters Test 1.3.21
Продолжение §11.2: что внутри _tick M Dials. KB_PROF=1, Node 8.16.2 с --trace-gc, один сервер без браузера и без второго стенда, units=metric, SECONDS_PER_THEME=60 node bench/replay.js "$T" m5.
- По типам виджетов основное время — text: 1,54–1,69 мс на тик из ~2 мс; adial 0,21–0,34. Сборка мусора не причина: максимум 6,4 мс за весь прогон (Mark-sweep инкрементальный, шаги ≤2 мс).
- Причина в text — «grow» у 30 цифр шкал: размер меняется каждые 0,02, и каждый раз цифра заново растрировалась и масштабировалась попиксельно через замыкание на каждый канал.
- Исправление: плоский растр до grow кэшируется в виджете по тексту и цвету (shared/hud.js `x.base`, `_textFinish`); масштаб вынесен в shared/hud_text.js `scale` с таблицами столбцов/весов. Побайтно совпадает со старым scaleRgba (15 размеров 1,02–1,30 на «120» шрифта m5_num и случайный буфер — 0 расхождений). На этом ПК масштаб 0,58 → 0,21 мс на цифру 80×43, растр 0,11 мс больше не повторяется.
| сборка | ticks | tick p50/p95/p99/max мс | gap p95/p99/max мс | >50 мс | text мс/тик |
|---|---:|---|---|---:|---:|
| 1.3.20 (3e6fcad) | 1803 | 2,09/4,25/5,30/9,95 | 34,20/45,75/85,57 | 17 | 1,54–1,69 |
| 1.3.21 | 1817 | 1,22/2,34/4,65/7,72 | 34,19/35,17/64,70 | 3 | 0,70–0,81 |
В обоих прогонах ни одного интервала >100 мс, все длинные — вне _tick (ожидание таймера). Значит 217/250 мс из §11.2 в одиночном прогоне не воспроизводятся; там параллельно работал второй сервер/браузер на 2 CPU. Число длинных интервалов шумное, сравнивать надёжно только время внутри тика. Атом A3960 медленнее этого ПК в несколько раз — там выигрыш в мс соответственно больше, но на машине не измерено.
gallery и motion OK. USB-пакет не собран: в этой среде нет oap-sdk из x_call, сборка со заглушкой на машину не ставится.

## §13 • 2026-12-17 • claude/project-thread-ei7841 • b28afff → Jitters Test 1.3.22
Гипотеза: паузы ~300 мс на машине даёт страница приложения на центральном экране — она рисуется в том же потоке Node, что и приборка. Подтверждение из лога машины 1.3.12 (`loop MAIN: 271.6 ms per frame in JS (draw 223.6, png 3, hmi 45)`, программный путь, не GPU) и из кода: `kit/runtime/display.js present` растрировал кадр (`record.js play`) синхронно, а `page.js rail → tabValue('readouts') → page.slotLayouts → hud.slotsOf` на каждом кадре загружал, распаковывал и проверял ~50 тем.
Диагностика на стенде: Node 8.16.2, `--require` пробник async_hooks (колбэки >15 мс) + обёртка `Page.render`, профиль CPU страницы на Node 22 (inspector). Профиль 12 кадров вкладки Look: 590 мс, из них загрузка тем 218 мс, программная растеризация 348 мс.
Изменения:
- `shared/hud.js`, `shared/z_hud.js` `slotsOf`: память слотов по теме, сбрасывается при изменении файлов тем (`layouts.onChange`). Профиль: 590 → 286 мс на 12 кадров.
- `kit/runtime/record.js playSliced` + `display.js present`: программный кадр растрируется кусками ≤8 мс (по часам самого устройства), каждый в своём обороте цикла событий; первый кусок — не в обороте записи кадра. `mgu.js loop`: следующий программный кадр не раньше, чем через время предыдущего (страница — не больше половины потока); в строку `loop MAIN` добавлен `longest slice`.
- `shared/hud.js _tickStats`: паузы >100 мс в 30-секундной строке `updates:` (число, худшая: сколько заняло предыдущее обновление, на сколько опоздал таймер); пауза >200 мс — отдельная строка WARN `cluster update held up`, не чаще раза в 10 с.
- `kit/runtime/mgu.js fileLog`: строки лога копятся и пишутся `fs.appendFile` в фоне раз в 300 мс (FATAL и выход — синхронно); `fulllog.js flushLater`: фоновая запись полного лога вместо синхронной записи до 512 КБ раз в секунду. Проверено отдельными тестами на Node 8 (20 000 строк полного лога, 6000 строк + ротация + FATAL обычного). На стенде mgu.js не работает (его заменяет hu-stub), так что на стенде этот пункт не проверяется.
Замеры (один сервер, Node 8, MAIN открыт, units=metric, SECONDS_PER_THEME=60 replay m5; база — b28afff):
| вкладка страницы | сборка | ticks/мин | gap p95/p99/max мс | >50 мс | колбэки >15 мс | Page.render синхронно p50/max мс |
|---|---|---:|---|---:|---:|---|
| Look | b28afff | 1810 | 34,18/36,38/119,86 | 15 | 29 | 46,0/218,5 |
| Look | 1.3.22 | 1818 | 34,16/35,37/51,05 | 1 | 6 | 11,6/113,6 |
| Settings (10 кадров/с) | b28afff | 1600 | 67,66/73,87/85,65 | 554 | 1097 | 39,8/130,5 |
| Settings | 1.3.22 | 1818 | 38,86/41,01/43,06 | 0 | 5 | 1,1/45,0 |
Оставшиеся колбэки >15 мс в 1.3.22 — сборка темы при её выборе (panel build 282 и 123 мс) и первый кадр страницы при старте; во время показа темы их нет. Цифры ПК; на машине страница была ~4,5 раза медленнее (223 мс против ~49 мс здесь до правок), но куски ограничены по времени самого устройства.
Регрессии: gallery, motion, media (vector, highway), windows new, coexist, cruise, signals-order OK; shader_budget --all без отметок падения.
Не проверено: путь GPU-рендерера страницы (там растеризации в JS нет), реальная машина. USB-пакет не собран (нет oap-sdk). На машине смотреть `cluster update held up`, `gaps over 100 ms` и `longest slice` в Settings → Log.

## §14 • 2026-12-17 • main • 3f5d21e → JittersCluster 1.3.19
Владелец проверил Jitters TEST 1.3.22 на машине: стабильный FPS, лагов нет, отрисовка намного быстрее. Код перенесён в основное приложение, тестовое удалено.
- apps/jitters_cluster: main.js, hud/layouts/m5.json, highway.json из apps/jitters_test; app.json — только version 1.3.19 (id, UUID, loggingId OAC1, autostart, значения по умолчанию основного приложения сохранены).
- Убраны изменения, нужные только тестовому id: shared/screen.js и shared/z_screen.js возвращены к 5683ba6 (тестовая версия писала heartbeat под именем jitters_test и уступала панель основному приложению), из shared/hud.js убраны три проверки screen.regularOn.
- apps/jitters_test удалён, ссылки в bench/ и tools/ снова на jitters_cluster. Записи CHANGELOG 1.3.18 (не было) и 1.3.19.

## §15 • 2026-12-17 • test/native-media-windows • вход 8a354fa4ca9bec05ff62cb93f607034153508382
Сверка после §14. git ls-remote --heads origin main test/native-media-windows показал только main 8a354fa, git switch --no-track -c test/native-media-windows origin/main, git status --short пуст, git log -2 показывает 8a354fa и dac2c43. git remote -v указывает на https://github.com/Jitters0/JittersCluster.git. Локальный main остаётся на 5683ba6. В apps/jitters_cluster/app.json версия 1.3.19.
Гипотеза о пригодности встроенной сетки отвергнута статически. [shared/hud.js](https://github.com/Jitters0/JittersCluster/blob/8a354fa4ca9bec05ff62cb93f607034153508382/shared/hud.js#L2701-L2715) при сообщении списка перестраивает тему в штатный режим до исчезновения плюс 1 с. Результат согласуется с сообщением владельца. Он уточнил, что оба окна справа. Это не определяет границ или события вызова. git -C ../.cluster-research/idrive-apps show FETCH_HEAD:native/cluster-render/cluster-render.conf (c3e38c8, строки 111–127, 159–170, ссылки в PLAN). Реальный hello не получен.
Изменены только PLAN, HANDOFF и журнал. Код не откатывался. Стенд в этом этапе не запускался. База проверена, далее отдельно собрать jitters_grid и проверить над моделью штатной панели.

## §16 • 2026-12-17 • test/native-media-windows • вход 2d1c8e7 от 8a354fa • Jitters Grid 1.0.0
Гипотеза — отдельная сетка поверх штатного экрана сохранит ориентиры, даже когда HudApp сам убирал бы всю тему. На машине пока нет результата. Проверенный commit реализации 6711cb42c8af1983e30f51f14580991953b0e7d4. Только новая утилита и тестовый стенд. git diff 8a354fa -- apps/jitters_cluster shared kit пуст.

- [app.json](https://github.com/Jitters0/JittersCluster/blob/6711cb42c8af1983e30f51f14580991953b0e7d4/apps/jitters_grid/app.json#L1-L28) и [start, speed, show, hide](https://github.com/Jitters0/JittersCluster/blob/6711cb42c8af1983e30f51f14580991953b0e7d4/apps/jitters_grid/main.js#L8-L75). Проверка в каталоге §0 версии 0.1.0, interfaces → de.bmw.infotainment.vehicle.Vehicle2, версия 1.3, serviceId 46361, instance '1' → 1, statusCarSpeed2 getter 8, notifier 32776, группы 1 и 3. Единственное дополнительное чтение через kit/runtime/signals.js watch, speedVehicleCentreOfGravity строго 0, отключение при потере доступности или 6500 мс тишины, pollMs 2000. Положение P водитель проверяет сам. Сетка не подписывается на кнопки, данные телефона и музыку. При отключении закрывает свой сокет. Без contend, exclusive и cutout.
- [grid()](https://github.com/Jitters0/JittersCluster/blob/6711cb42c8af1983e30f51f14580991953b0e7d4/apps/jitters_grid/grid.js#L1-L38) использует kit Canvas и visible.hoodY. На первом просмотре подписи Y пересекались с точками, убраны точки под этими подписями. Проверен PNG с тёмной подложкой только для просмотра из /px. В слое фон прозрачный. Общий движок и встроенную калибровочную тему не меняли. bench/server.js теперь передаёт размеры целей как [upstream hello](https://github.com/robertnisipeanu/idrive-apps/blob/c3e38c830b0f71e4eb9537c08ddd1ce7bbc4a2b4/native/cluster-render/src/server.cpp#L1309-L1319), bench/run-app.js передаёт команды двух кнопок RHMI.
- Результаты [bench/grid.js](https://github.com/Jitters0/JittersCluster/blob/6711cb42c8af1983e30f51f14580991953b0e7d4/bench/grid.js#L1-L97) ниже. R и команда чистой сборки в HANDOFF. Рабочая копия на 18681 использовала stub, 18682–18683 тот же dist через BENCH_STAGE, 18685–18686 чистый dist с SDK. Для каждой пары один порт у сервера и клиента, сервер остановлен после прогона.

```sh
export BENCH_NODE="$R/node8"
BENCH_PORT=18681 BENCH_DATA="$R/grid-data-18681" node bench/server.js jitters_grid
BENCH_PORT=18681 node bench/grid.js timeout
BENCH_PORT=18682 BENCH_DATA="$R/grid-data-18682" BENCH_PIXEL_MIB=1 BENCH_STAGE="$PWD/dist/jitters_grid" node bench/server.js jitters_grid
BENCH_PORT=18682 node bench/grid.js refused
BENCH_PORT=18683 BENCH_DATA="$R/grid-data-18683" BENCH_RENDERER=old BENCH_STAGE="$PWD/dist/jitters_grid" node bench/server.js jitters_grid
BENCH_PORT=18683 node bench/grid.js
BENCH_PORT=18684 BENCH_DATA="$R/grid-check-main" node bench/server.js
BENCH_PORT=18684 node bench/windows.js new
BENCH_PORT=18685 BENCH_DATA="$R/grid-data-18685" BENCH_STAGE="$R/grid100/dist/jitters_grid" node bench/server.js jitters_grid
BENCH_PORT=18685 node bench/grid.js
BENCH_PORT=18686 BENCH_DATA="$R/grid-data-18686" BENCH_FIRST_HELLO_MS=10000 BENCH_STAGE="$R/grid100/dist/jitters_grid" node bench/server.js jitters_grid
curl -fsS -X POST http://127.0.0.1:18686/signals -d '{"mode":"manual","values":{"speed":0}}'
sleep .3
curl -fsS -X POST http://127.0.0.1:18686/grid -d '{"show":true}'
sleep 11
curl -fsS http://127.0.0.1:18686/scene
```

Стенд Node 8.16.2, четыре grid OK, windows OK на основной M Dials с Check Control и reconnect. До ручного включения 0 слоёв, после один image 810×610 в (1070,40), 13 374 из 494 100 пикселей с alpha > 0. Проверка самих пикселей не нашла меток под козырьком, в Check Control или в нижних 60 строках. Предупреждение bench о правом верхнем угле буфера относится к прозрачной части. Синтетические listShown true/false/true и ccm 123 не изменили ref и не создали cutout. Это не моделирует штатные пиксели или аппаратное вытеснение сцены. Hide, разрыв, движение, пауза данных и реальные 120 с таймера возвращали 0 слоёв. При 1 MiB подтверждён отказ renderer refused, при задержке hello 10 с закрытие через 8 с и /scene = []. Возобновление только вручную.

Чистая сборка из git archive 6711cb4 в ../.cluster-research/grid100 по HANDOFF с каталогом §0 и oap-sdk из x_call 4.25.3 (index.js SHA256 7285f58056eba3d6f5d7f5aa6523d28ab257efd4c1b452b6e3559d9cc5dee0e0). find dist/jitters_grid/source/javascript -name '*.js' -print0 | xargs -0 -n1 "$R/node8" --check прошёл для 31 файла. Сравнение tarfile с dist/source по каждому файлу, SDK index.js с входом, проверки UUID приложения и двух bundles с основным и старым тестовым приложениями прошли. BENCH_STUB отсутствует. Проверка repoCatalog и catalog.plan как в §6 с установленным 1.3.19 даёт installed для jitters_cluster и available для jitters_grid. [usb-repo](https://github.com/robertnisipeanu/mgu-store/blob/83185d5a3143f6ea28a81d9814ce6660f49b25db/deploy/mgu-install.js#L1788) сформировал schema 2 с единственным jitters_grid 1.0.0. SHA256 TGZ 5b783e22462c580d73ba2d566f190a1bd92e2e9423576c7cd1ed6eaa805911cb совпадает с catalog.json. unzip -t OK, Jitters-Grid-1.0.0-6711cb4-USB.zip SHA256 2432b9345db2c6711a66abf0dbc829325a73eaa95dd2adf6f45a030eff1caa36. Архив только владельцу.

DoD утилиты на эмуляторе пройден. Нет установки на BMW, измеренной рамки и признака звонка. Следующий шаг — по фото сопоставить метки с границами окна, далее проверить вариант для M Dials по PLAN.

## 17. 2026-12-17 • test/native-media-windows • 508199368e2a8cc56abb5a415614de90f5c9b705
Гипотеза — правое окно можно измерить по сетке, но исчезновение всей темы может происходить и вне HudApp. Владелец прислал три фото 1824×1368 и видео 8.23 с, 30 fps. Сетка видна до и после, во время списка исчезают даже метки слева от него. Видео по выборкам 0.0/0.8/1.067/1.15/1.483/1.567 и 3.167/3.350/3.550/3.750 с показывает исчезновение сетки ещё до списка и её возврат при исчезновении списка. [Grid](https://github.com/Jitters0/JittersCluster/blob/6711cb42c8af1983e30f51f14580991953b0e7d4/apps/jitters_grid/main.js#L48-L67) не слушает список. Это не даёт статуса слотов, момента подтверждения рулём и причины переключения. Личные материалы вне git.

python3 ../.cluster-research/fit.py (локальный NumPy, ручная оцифровка). Два независимых преобразования пикселей фото в panel по 30 крестам, ещё 15 контрольных на каждом, максимальная невязка 2.09 и 1.68 px с округлением вверх. Поправки на сдвиг камеры по логотипу, спидометру и правому краю шкалы (+2,+3) и (−1,−1). Рамка фото (1215,700) (1646,703) (1648,1008) (1217,1011) даёт x≈1221…1833 y≈179…602, значок заголовка с y≈105, низ панели с y≈640. Запас до x=1200…1856 y=80…620 учитывает тень, точность ручной привязки и заголовок. Невязка по меткам не гарантирует точность границ для других машин.

git ls-remote origin HEAD refs/heads/main refs/heads/test/native-media-windows подтвердил main 9f7d564 и тест 5081993. git -C ../.cluster-research/idrive-apps show c3e38c8:native/cluster-render/src/server.cpp и [format_status](https://github.com/robertnisipeanu/idrive-apps/blob/c3e38c830b0f71e4eb9537c08ddd1ce7bbc4a2b4/native/cluster-render/src/server.cpp#L2497-L2616) дают target и владельцев слоёв. Это upstream, версия BMW неизвестна. DoD геометрии пройден, изменены только PLAN, WORKLOG и HANDOFF, откатов нет. Далее проверить одновременную видимость в модели, оставить BMW при отсутствии подтверждения.
## 18. 2026-12-17 • test/native-media-windows • 6460f00
По просьбе владельца сравнить исчезновение левой и правой сетки при открытии музыки. [Jitters Grid 1.1.0](https://github.com/Jitters0/JittersCluster/blob/61d3b5b617be52ef9978594f0043ec4396c2ef65/apps/jitters_grid/main.js#L38-L82), тот же jitters_grid / JCG1. grid.js grid(rect) оставляет прозрачными скорость X3, Check Control и нижнюю полосу. main.js show(side) выводит только выбранные слои, без реакции на музыку. Таймер общий внутри сеанса, повторный выбор не продлевает его. Один сокет для двух независимых image на общей цели panel. P вручную, приложение проверяет только свежую нулевую скорость. Нет автозапуска, управления рулём, запроса статуса слотов или диагностики. Изменены только Grid и bench/grid.js, run-app.js, server.js. Черновик M Dials исключён из коммита.

Команды из чистой копии исходников с oap-sdk и каталогом §0. Пути временных файлов за пределами git.
```sh
R=/workspace/.cluster-research
D="$R/g11"
(cd "$D" && MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" python3 kit/tools/build.py jitters_grid)
find "$D/dist/jitters_grid/source/javascript" -name '*.js' -print0 | xargs -0 -n1 "$R/node8" --check
(cd "$D" && node "$R/g11test.js" 61d3b5b617be52ef9978594f0043ec4396c2ef65)
bash "$R/startg11" 18691 timeout
BENCH_PIXEL_MIB=5 bash "$R/startg11" 18692 partial
BENCH_PIXEL_MIB=1 bash "$R/startg11" 18693 refused
BENCH_RENDERER=old bash "$R/startg11" 18694
```
startg11 задаёт BENCH_NODE=$R/node8, BENCH_STAGE=$D/dist/jitters_grid, BENCH_PORT из первого аргумента и новый BENCH_DATA, запускает node bench/server.js jitters_grid и через 1.5 с node bench/grid.js со вторым аргументом. g11test.js вызывает repoCatalog и catalog.plan из MGU Store 83185d5 для установленных 1.3.19 и Grid 1.0.0. Результаты installed и update соответственно. TGZ SHA256 b761a2457a4f0db0055a8a393f3041c77075f563cd2ac4bc6f75fd1d259384d9, Node 8 syntax OK. Buffer.equals правого grid() из 1.0.0 с grid(right) из 1.1.0 дал true, 13374 из 494100 пикселей. Слева 11482 из 512400. Отдельные режимы по одному слою, Both два. Ни одного пикселя в проверенных запрещённых зонах. Имитация списка не трогает ref. При 5 MiB отказ второго слоя освобождает первый, при 1 MiB нет слоёв. Старый hello работает. Ни одна из этих проверок не моделирует композицию BMW.

Все четыре запуска дали grid OK. При переключении с правой сетки на обе через 115 с показ завершился через исходные 120 с, потеря связи, ненулевая скорость и просрочка тоже остановили сеанс. Откатов нет. DoD Grid на стенде пройден. Далее тест видимости на стоянке по HANDOFF и проверка условного окна в M Dials.

## 19. 2026-12-17 • test/native-media-windows • a316c6f
Гипотеза — когда BMW оставляет panel поверх списка, один cutout сохраняет остальные слои и не требует повторной загрузки. Если panel уже вытеснена, вырез её не вернёт. [Идентификатор TEST](https://github.com/Jitters0/JittersCluster/tree/3f5d21ee64ca6c0fcc9d3daaed11ced7897d9ca0/apps/jitters_test) восстановлен для установки рядом с обычным приложением. Версия 1.3.23, jitters_test / JCT1, запуск вручную, Off при чистой установке. Существующие каталоги hud и zhud совпадают с 1.3.19 по git tree, NOTICE без изменений (включая прежний пробел на строке 119). В shared/screen.js и z_screen.js изолированы файлы состояния по id тестового приложения, идентификатор обычной версии сохранён. bench/coexist.js проверяет оба режима.

[HudApp._nativeList](https://github.com/Jitters0/JittersCluster/blob/b5f408b2345cc66f2d3f8f08a0364f2eaef3da9c/shared/hud.js#L2712-L2770) сохраняет фильтр slot 0x202 / content 0x1000351 map 1/2 и паузу 1 с при закрытии. При уже загруженной M Dials в TEST, target panel 0x203 shown 1920×720, совпадении владельцев и числа слоёв по подключениям и canCut запрашивает вырез §17 id 1. При отсутствии подтверждения — штатный режим. При переходе списка в map 3, изменении владельцев, отказе, смене темы, отсутствии статуса 2 с и разрыве отдельный вырез снимается, при восстановлении не повторяется. Check Control id 0 независим. Опрос прежний, каждые 250 мс. Снимок status не даёт атомарной блокировки чужих слоёв между опросами. Контроль по имени клиента не проверяет личность процесса. Кнопки, круиз, FPS и подписки не менялись.

Проверки из чистого git archive b5f408b с командами HANDOFF. В bench/server.js panelSnapshot имитирует строки [Server::format_status](https://github.com/robertnisipeanu/idrive-apps/blob/c3e38c830b0f71e4eb9537c08ddd1ce7bbc4a2b4/native/cluster-render/src/server.cpp#L2535-L2613). Сначала на локальной сборке проверены bench/windows.js, right-window.js с обычным и старым hello и media.js на штатном приложении. При чистой сборке и трёх одновременных серверах фиксированная задержка 2200 мс оказалась короче загрузки, в журнале reveal 2597 мс, тест не дошёл до открытия списка. [d4717e0](https://github.com/Jitters0/JittersCluster/blob/d4717e049fcb5623b2b89ec435db8634c9eb2550/bench/right-window.js#L16-L37) добавил проверку готовности всех видимых слоёв и снятия заставки с пределом 8 с, без изменений кода приложения.

Повторные тесты по HANDOFF на системном Node 24 и Node 8.16.2 в приложении, тестовый скрипт из d4717e0. right-window OK, 26 видимых слоёв с теми же ключами при открытии, изменении метаданных, кратком закрытии и повторном открытии. Два независимых cutout и затем ноль. parked, unknown, refuse, shared, silent, disconnect, listParked и Vector дают BMW без зависшего выреза. Старый hello OK, windows OK, heartbeat isolation OK, обычная версия media.js off/m5/vector/highway OK. Чистая сборка jitters_test@1.3.23.tgz SHA256 c3bb677d5f49e65b87d99de4a8da0baf40e1c2d90d3c6f3682a9d85e75f97004, 89 JS прошли --check. python3 "$R/check-window.py" сравнил файлы в TGZ и dist, SDK с оригиналом, UUID приложения и двух bundles с основной сборкой. node "$R/g11test.js" b5f408b2345cc66f2d3f8f08a0364f2eaef3da9c даёт available для TEST, installed для JittersCluster. Только модель протокола. Не подтверждены одновременный показ на машине, сигнал звонка, фактическая видимость заголовка и обработка руля. Нужен кадр с двумя сетками.

## 20. 2026-12-17 • test/native-media-windows • d4717e0 • публикация Grid
Владелец уточнил, что скачивает только из main, и прямо попросил разместить там обновление сетки. Выборочно опубликовали только [Grid 1.1.0](https://github.com/Jitters0/JittersCluster/commit/36a3b674f7f02b64a8630aac0f2704e16a9a944b). В чистом worktree publish/jitters-grid-main на 9f7d564 после git fetch origin main и сверки HEAD выполнили git restore --source=61d3b5b --worktree -- apps/jitters_grid, git diff --check, git add apps/jitters_grid и отдельный commit. git rev-parse HEAD:apps/jitters_grid совпал с 61d3b5b:apps/jitters_grid. node ../g11test.js "$(git rev-parse HEAD)" дал update с 1.0.0, installed для основной 1.3.19. git remote -v, git branch --show-current, git status --short, git push origin HEAD:refs/heads/main. git ls-remote origin HEAD refs/heads/main и повторный git fetch origin main подтвердили 36a3b674f7f02b64a8630aac0f2704e16a9a944b. git diff --name-only 9f7d564 FETCH_HEAD дал только apps/jitters_grid/{app.json,grid.js,main.js}. Без переноса TEST, отчётов и bench в основной канал. Откатов нет. DoD публикации пройден, установка и сравнение на BMW остаются владельцу.

## 21. 2026-12-17 • test/native-media-windows • 97d935fd8c9066c2d942df120f8feec46f9a53dc
Проверка гипотезы локального перекрытия по ролику владельца X3. Реальная приборка, версия по экрану не читается. В [Grid 1.1.0](https://github.com/Jitters0/JittersCluster/blob/36a3b674f7f02b64a8630aac0f2704e16a9a944b/apps/jitters_grid/main.js#L38-L83) нет обработчика списка, обе картинки используют общий panel. Команды вне репозитория (V — локальный файл владельца)
```sh
ffprobe -v error -select_streams v -show_entries stream=width,height,duration,avg_frame_rate,nb_frames "$V"
python3 stats.py "$V"
awk '($1>100||$2>100)&&$3>200{print NR-1,$0}' rows
```
Локальный анализатор в ../.cluster-research/newgrid. Для повторения без скрипта ffmpeg -v error -i "$V" -vf crop=1140:420:140:250 -pix_fmt rgb24 -f rawvideo - . Отсчёт с нуля. Бирюзовые подписи y[20,58), x[235,530) и [660,960), более 100 пикселей G−R>42, B−R>40, G>95. Заголовок y[47,98), x[820,1010), более 200 пикселей R−G>75, R>120. Визуальная сверка переходов и светлой рамки.

715 кадров, 1280×720, 30 fps. Первый кадр без сетки / первый с заголовком / первый с вернувшейся сеткой. Левая 18/19/42 и 100/101/125. Обе синхронно 223/224/246 и 296/298/321. Паузы 800, 833, 767, 833 мс. Единственное совпадение заголовка и меток в кадре 246 (8.200 с), рамка уже исчезает. Во всех четырёх случаях видна загрузка CarPlay, стабильного совместного показа нет. Интервалы без заголовка на других участках не приписываем музыке. Нет подтверждения состояния слотов, причины возврата, звонка или поведения заполненного списка. Само удаление правых пикселей недостаточно. Изменены только документы, откатов нет. Следующий шаг — сопоставить target/layer со статусом 0x202 и 0x203 без изменения прав на слоты. [Обработка parked upstream](https://github.com/robertnisipeanu/idrive-apps/blob/c3e38c830b0f71e4eb9537c08ddd1ce7bbc4a2b4/native/cluster-render/src/slots.cpp#L1242-L1282) лишь возможный механизм.

## 22. 2026-12-17 • test/native-media-windows • 2fc248c18fb66df72507d8c3267367c3a435afba
Гипотеза §21 — при вытеснении панели часть выборок во время списка покажет map 3 либо target parked. [Grid 1.2.0](https://github.com/Jitters0/JittersCluster/blob/fea3c017c24a36c148c65c62f83f65e4f48a4138/apps/jitters_grid/probe.js#L4-L44) в show() после показа всех слоёв читает локальный status раз в 200 мс, максимум один запрос в полёте. При потере ответа новых запросов до ответа или следующего сеанса нет. На Hide показывает число выборок с видимым 0x202/0x1000351 и состояние сцены target panel в 0x203. Знак ? означает отсутствие подтверждения. События target parked и уход слоя из shown учитываются за весь сеанс независимо от списка. Ни перехвата, ни новых сигналов, ни сохранения строк status. Это показания ПО, физический экран они не подтверждают.

Команды из §18 с D=$R/g12, Grid из fea3c01, MGU_SOMEIP_CATALOG и SDK прежние. "$R/node8" bench/grid-probe.js и --check JS прошли. TGZ SHA256 590cd38e3271b85463821c55a97533b7c4b764e00f2c6dd3d262f7309e2b8b8d. При параллельном запуске стендов фиксированные 200 мс иногда застали pending. В bench/grid.js добавлено ожидание готовности до 1500 мс. bash "$R/startg12" 18903, BENCH_PIXEL_MIB=5 bash "$R/startg12" 18904 partial и BENCH_RENDERER=old bash "$R/startg12" 18905 дали grid OK. В логе bench/run-app.js для синтетических ответов bench/server.js 9 выборок списка, 3 shown, 3 parked, 3 неизвестных. Без проверки на BMW.

По ранее указанному владельцем единственному каналу загрузки Grid использован отдельный worktree publish/jitters-grid-main и процедура §20 с исходником fea3c01. node "$R/g12test.js" "$(git rev-parse HEAD)" дал update с Grid 1.1.0. После проверки remote, ветки и статуса git push origin HEAD:refs/heads/main и git fetch origin main подтвердили [c6a9bce](https://github.com/Jitters0/JittersCluster/commit/c6a9bceea6775657790e29e14fe4fe01c0fe7834). Только app.json, main.js и probe.js утилиты Grid, JittersCluster 1.3.19 без изменений. Следующий шаг — фото результатов с центрального экрана на стоянке.

## 23. 2026-12-17 • test/native-media-windows • fb0d81fad40cbeee303f935cb392c2ddeea3e036
На фото X3 Grid 1.2.0 зафиксированы 16 выборок списка, shown 0, parked 0, other 2, неизвестных 14. Panel parked unseen, Layer loss seen. Гипотеза о подтверждённой парковке не доказана. [show и hide](https://github.com/Jitters0/JittersCluster/blob/c6a9bceea6775657790e29e14fe4fe01c0fe7834/apps/jitters_grid/main.js#L13-L96) проверяют active, при скрытии очищают его до закрытия сокета. Один или несколько ранее показанных слоёв покинули shown в ходе сеанса. Точного времени, причины и привязки к списку у флага нет. [Probe.sample](https://github.com/Jitters0/JittersCluster/blob/c6a9bceea6775657790e29e14fe4fe01c0fe7834/apps/jitters_grid/probe.js#L10-L31) теряет состояние target при отсутствии строки нужной сцены 203. node bench/grid-probe.js дал probe OK. git -C ../.cluster-research/idrive-apps show c3e38c8:native/cluster-render/src/compositor.cpp | sed -n '3525,3563p' показывает [разные причины](https://github.com/robertnisipeanu/idrive-apps/blob/c3e38c830b0f71e4eb9537c08ddd1ce7bbc4a2b4/native/cluster-render/src/compositor.cpp#L3525-L3562) перехода, установленная версия неизвестна. Результат разобран, только документы. Следующий шаг — учитывать target отдельно, отмечать layer state и категорию reason относительно интервала 202. Не переносить вырез в main.

## 24. 2026-12-17 • test/highway-dds2 • c6a9bceea6775657790e29e14fe4fe01c0fe7834
По решению владельца §23 отложен. Оставляем полное скрытие при музыке. Ветка создана от origin/main, история журнала перенесена с 04f8b45. На фото X3 Highway в Cruise две строки waiting for first sample с интервалом 30 с. Это отсутствие первого непустого пакета, не доказательство недоступности DDS2. manifest.json чистой сборки содержит de.bmw.infotainment.displaydata.DisplayDataServer2 instance 1 functionalLibraryData rs. Каталог §0 service 45222 v2.0, getter 1, notifier 32769, group 1. Реальная конфигурация из генератора прошивки и доступность неизвестны.

Гипотеза — при старте без провайдера и пропущенном событии появления прежний [watch](https://github.com/Jitters0/JittersCluster/blob/c6a9bceea6775657790e29e14fe4fe01c0fe7834/kit/runtime/signals.js#L53-L104) не выполняет getter даже при последующей локальной доступности. До изменения node "$R/check-dds" (перенесён в bench/dds-recovery.js) дал 0 чтений и waiting for first sample. [Исправление](https://github.com/Jitters0/JittersCluster/blob/c0dff3b39f637988aaba28baf1650f89c9d2579a/kit/runtime/signals.js#L53-L130) повторно проверяет локальный isAvailable на прежнем таймере 5 с только по opt-in. [Cruise.watch и summary](https://github.com/Jitters0/JittersCluster/blob/c0dff3b39f637988aaba28baf1650f89c9d2579a/shared/cruise.js#L26-L65) показывают стадию регистрации, отсутствие провайдера, getter, ошибку чтения или подписки. Нет новых регистраций, команд или изменения фильтров уставки. Восстановлена отдельная идентичность jitters_test / JCT1 с разделением heartbeat, 1.3.24, автозапуск выключен.

Из git archive c0dff3b по HANDOFF. DDS2 recovery OK (1 чтение, потеря, ошибка чтения, возврат), ordered reads OK, DDS2 + Highway OK, heartbeat isolation OK, windows OK. На Node 8 тестовые assert.match и node:assert/strict были недоступны, заменили в двух проверках на совместимый assert, повторно обе прошли. Без изменений пакета. bash "$R/starttest" 18968 highway-feed и grep 'cruise DDS2' "$R/windowtest.18968.log" подтвердили в собранном приложении переход OFF → DCC ACTIVE 80 → STANDBY → OFF по синтетическим сигналам, видимые слои panel. Физические пиксели не проверялись. Все JS пакета прошли --check Node 8.16.2. python3 "$R/check-cc24.py" сверил файлы tar с dist/source, SDK и раздельные UUID основной и тестовой версии. node "$R/g12test.js" c0dff3b39f637988aaba28baf1650f89c9d2579a дал available для TEST и installed для основной версии. SHA256 TGZ 6a9d803b9e959ec56133845626b2af15f281bc16544b00d001339c1bd69b318b. Гипотеза воспроизведена в модели, на X3 не подтверждена. Требуется строка Cruise из кандидата. Без подтверждения не переносить в main.

## 25. 2026-12-17 • test/cruise-sources • c6a9bceea6775657790e29e14fe4fe01c0fe7834
Одна итоговая проверка источников на X3. Журнал и документы унаследованы из 1aa2ca7, код от main. Согласована публикация только отдельной утилиты и удаление Grid. Jitters TEST 1.3.24 не переносили. Гипотеза — при молчащем DDS2 на этой машине могут передаваться сведения первого DDS либо продольной индикации XCC. Поиск по именам полей, members и типам из каталога 0.1.0 SHA256 645b929b273197df927dd45d958e82c823a3f1f843f71587baaba03c205c74e4 (689 интерфейсов, 2319 fields, 665 events, 7411 типов). Первый поиск по setSpeed и cruise расширен до request, XCC, LDM и longitudinal. Поиск по именам не исключает сигналов с иной семантикой.

[Манифест](https://github.com/Jitters0/JittersCluster/blob/3dac0933da2e4173772b4b84aecd9c5de82b6648/apps/jitters_cruise/app.json#L10-L20) и [run, describe](https://github.com/Jitters0/JittersCluster/blob/3dac0933da2e4173772b4b84aecd9c5de82b6648/apps/jitters_cruise/sources.js#L1-L167). Все instance 1. Десятичные service / getter / notifier
- DDS2 45222 / 1 / 32769 — functionalLibraryData.ldmIconId, ldmIconState, ldmSetSpeed.ldmSetSpeedValue.
- DDS 45164 / 1 / 32769 — другой functionalLibraryData, ldmSym DCC=1, ldmSymColor, cruiseCtrlSpeedHUD UInt16. Единицы не подтверждены.
- LDM TrafficSignDisplayControl 13301 / нет / 32772 — displayDriverAssistanceLongitudinal.activeFuncLongitudinal, invalidFlag, dispRequestedSpeed.dispRequestedSpeedStatus, valueRequestedSpeed. XCC=1, HDC=2, SLD=3. У unitOfRequestedSpeedValue тип Bool без проверенного соответствия единицам.
- FASuS 46350 / нет / 32770 — displayDriverAssistenceSystemLongitudinalGuidance.activeFunctionDriverAssistenceSystemLDM и valueRequestSpeed. 4095 по умолчанию.
- StatusDisplayXADAndSpeed 12643 / нет / 32769 и 32770 — statusDisplaySpeed и statusDisplayXAD. Проверены только уведомления. У каталога одна instance, 2–4 не регистрировали.
- MultimodalControlDriverAssistance 13203 / 2 / 32769 — functionAvailabilityDriverAssistance.valueSetSpeed, default 4095. Доступность функции не доказывает включение круиза.
- Vehicle2 46361 / 8 / 32776 — statusCarSpeed2, только наличие контрольного сообщения. HMIControlAD.controlSpeedLock содержит unlockRequested, desiredDisplayedVelocity не идентифицирует уставку DCC. Не подставлять ограничения знаков, предложения, скорость автомобиля и навигационные данные.

Команды чистой сборки в HANDOFF. bench/cruise-catalog.py сверил все 8 полей. bench/cruise-sources.js использует hu-stub, собранный kit/signals и имитацию нативной привязки. Предварительная модель 5 источников расширена до 7 после проверки longitudinal. Node 8.16.2, ускоренный и реальный 40-секундный таймеры дали cruise probe OK. У имитации позднего DDS2 7 чтений, у Vehicle2 8, у трёх источников только с уведомлениями 0 чтений. Остановка, закрытие семи прокси, поздний ответ прошлого запуска, пропущенное событие, отсутствие конфигурации, отказ прокси и чтения проверены. --check прошёл. python3 "$R/check-cruise.py" сверил SDK x_call 4.25.3, файлы TGZ с dist/source и различие UUID приложения и bundles от Grid, TEST, JittersCluster. TGZ локальной сборки SHA256 9d510fbec8ba58ec0d70d71f43d602692ccfd987fbe8660a86b2e4080d099359. node "$R/store-cruise.js" 3dac0933da2e4173772b4b84aecd9c5de82b6648 (MGU Store 83185d5, repoCatalog и catalog.plan) даёт installed для 1.3.19 и available для Jitters Cruise 1.0.0, Grid отсутствует.

Проверенный код dad6ebc1f6ae21afec0d3396888753c3aa225dd7. В отдельном worktree publish/jitters-grid-main проверили git fetch origin main, HEAD и чистоту, перенесли только apps/jitters_cruise, git rm -r apps/jitters_grid. После git remote -v, git branch --show-current и git status --short выполнен git push origin HEAD:refs/heads/main. Повторные git fetch origin main и git ls-remote origin refs/heads/main подтвердили 3dac0933da2e4173772b4b84aecd9c5de82b6648. git diff --exit-code c6a9bce FETCH_HEAD -- apps/jitters_cluster shared kit пуст. Реальная прошивка, установка, выдача сигналов и пригодность уставки не подтверждены. Следующий шаг — один результат с машины на стоянке, без вождения и повторных экспериментов при отсутствии источников.

## 26. 2026-12-17 · test/runtime-cleanup · 3dac0933da2e4173772b4b84aecd9c5de82b6648
Гипотеза — отложенный поиск полей мешает cadence. Восстановлены документы и тесты Cruise из b693ba9. git archive HEAD в чистый каталог, ln -s "$R/inputs/oap-sdk" oap-sdk, export MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json", python3 kit/tools/build.py jitters_cluster && python3 kit/tools/build.py jitters_cruise && node bench/cruise.js && node bench/signals-order.js — OK. ESLint 8.57.1 (bash "$R/lint", shared/*.js kit/runtime/*.js apps/*/*.js) выявил 7 неиспользуемых символов.
[Таймер](https://github.com/Jitters0/JittersCluster/blob/3dac0933da2e4173772b4b84aecd9c5de82b6648/shared/hud.js#L1020) вызывает timeInterfaces, cruiseInterfaces и при отсутствии данных probe и dump. "$R/node8" "$R/cost.js" (по порядку эти 4 вызова, info считает байты) 5 раз 613–1027 мс, 3175 сообщений по сумме 245251 байт. Новый bench/catalog-fixture.js подставляет каталог только в bench. SECONDS_PER_THEME=30 bash ../run-audit 19032 before-audit replay m5 — 6 чтений, gap p50/p95/p99/max 32.999/34.460/40.403/934.435 мс. BENCH_NODE="$R/node8" node bench/startup.js dist/jitters_cluster m5 5 — both 632/487/546/572/561 мс. Видимый FPS неизвестен. Первый общий replay остановлен из-за safe_start (Alpina → Minimal), повторить с session.json {"starts":1}. База установлена, дальше убрать поиск из runtime и перепроверить.

## 27. 2026-12-17 · test/runtime-cleanup · 3dac093 → fd0c3c1
Гипотеза §26 проверена. [HudApp](https://github.com/Jitters0/JittersCluster/blob/fd0c3c1e356d40a6d757b8ec3eaab7e32aba34cd/shared/hud.js#L1018) сохраняет подписки без таймера каталога. Удалены неиспользуемые Cartime.available, Cruise.heard, kindsOf, переменные HudApp, z_hud и sheet, повтор MEDIA_INST. z_hud использует общие calibration, sun и Runs, совпадение кроме заголовков проверено diff, авторство сохранено. Из app.json убраны 4 модуля. node tools/timeprobe.js "$MGU_SOMEIP_CATALOG" | wc -l даёт 3174 строки без метки локальных часов, один разбор. [Time](https://github.com/Jitters0/JittersCluster/blob/fd0c3c1e356d40a6d757b8ec3eaab7e32aba34cd/shared/page.js#L902) включает cartime. [Cruise](https://github.com/Jitters0/JittersCluster/blob/fd0c3c1e356d40a6d757b8ec3eaab7e32aba34cd/apps/jitters_cruise/sources.js#L63) разделяет compact/detail, пропускает повторные подписи и ошибку чтения прежней ревизии.
Команды сборки и тестов в начале HANDOFF. ESLint 7 → 0, 114 JS прошли Node 8 --check, обе сборки OK. bench/runtime-cleanup.js сначала упал на необязательном HUD nav. Проверены layouts, ни один nav не использует. Оставил поддержку внешнего HUD и тест на появление nav в комплекте. Проверены 57 модулей и фильтры, тесты motion, signals-order, cruise, 8 полей каталога и cruise-sources (ускоренно и 40 с, в том числе поздний отказ и отсутствие getter) OK. windows и media OK, включая 500 циклов и reconnect. Startup both 614/527/545/512/513 мс, медиана 561 → 527, те же 26 слоёв, 8147840 байт, pending 0. Один TGZ JittersCluster 20175931 → 20168987 байт.

Два прогона M Dials по 30 с в порядке до/после, после/до. Отдельно 5 тем по 6 с после 3 с прогрева со вторым запуском. Замер JS, интервалы в мс p50/p95/p99/max, длинный >50. Результаты относятся к активной части, не загрузке и смене тем.

|Сценарий|До|После|>50 до → после|
|---|---|---|---|
|m5 30|32.999/34.46/40.403/934.435|32.998/34.618/40.558/80.265|2 → 4|
|m5 repeat|33.003/35.234/51.25/1129.184|32.999/34.644/38.442/63.486|9 → 2|
|m5 5|33.012/34.143/35.438/40.209|32.996/35.132/44.363/64.085|0 → 1|
|alpina 5|32.997/34.307/37.214/54.678|33/34.181/39.988/41.047|1 → 0|
|highway 5|33.006/34.816/39.72/41.15|32.981/34.827/47.239/78.656|0 → 1|
|vector 5|32.999/34.202/37.084/37.55|33.003/34.309/36.056/57.935|0 → 1|
|z_corsa 5|50.826/52.478/53.505/53.873|50.925/52.7/57.476/57.759|109 → 114|

В каждой паре 6 → 0 чтений, основной выброс через ~25 с исчез. В первом прогоне стало больше небольших задержек, при смене Vector на новой сборке отмечено 212 мс вне окна замера. Zeiger Corsa сохраняет интервал около 51 мс. Не менять cadence ради метрик. Цель аудита выполнена, на BMW не проверено. Дальше при необходимости отдельно измерить переходы в bench/replay.js, физический вывод и доступность DCC остаются неизвестными. main не менять.

## 28. 2026-12-19 · test/concept-audit · c8f2cc6ac150eb5efa9900e56825d398c9ae5207
git fetch origin main → 3dac093. [Заявка G30](https://github.com/Jitters0/JittersCluster/issues/17#issuecomment-7838617119) сообщает повторный сбой Concept, номер версии не указан. 1.3.18 подтверждена для M Dials, не для Concept. Ветка создана от проверенной §27. node tools/shader_budget.js --all даёт для каждой из двух [CVIEW](https://github.com/Jitters0/JittersCluster/blob/c8f2cc6ac150eb5efa9900e56825d398c9ae5207/shared/shaders.js#L2254) 118 uniform vectors, 4312 tokens, loop load 9922. Это оценки, не предел GPU. В каталоге audit-after из §27 PREVIOUS_START=1 bash ../run-audit 19100 concept-base replay concept (после EPERM с разрешением локальных сокетов) 48 тиков за 6 с, p50/95/99/max интервалов 124.966/126.185/128.588/128.588 мс, pixel memory 3.1 MiB. BENCH_NODE="$R/node8" node bench/startup.js dist/jitters_cluster concept 3, первые два pixels 562/631 мс, pending 0. Сбой на этом стенде не воспроизведён. Гипотеза — снизить вычисления в шейдере без изменения показаний и безопасно обработать отказ. Далее сравнение бюджетов и изображения.

## 29. 2026-12-19 · test/concept-audit · c8f2cc6 → 6ad22852f1eefb5dae027a040abd148605fa3320
§28, третья исходная загрузка pixels 676 мс. [CVIEW](https://github.com/Jitters0/JittersCluster/blob/6ad22852f1eefb5dae027a040abd148605fa3320/shared/shaders.js#L2257) теперь читает индекс и две плоскости. tools/bake_concept.js переносит геометрию за пределы приложения, shared/concept.js сверяет её с layout. Полноразмерные плитки 5373952 байта заменены смешанными 3604480 байт. Сохранены u_val и перевод шкалы, исправлен шрифт °C/°F. [HudApp](https://github.com/Jitters0/JittersCluster/blob/6ad22852f1eefb5dae027a040abd148605fa3320/shared/hud.js#L2890) использует staging и проверку обеих привязок, при render_state снимается только ограничение Concept. Старый renderer сохраняет 125 мс. bench/server.js учитывает готовность Concept, page.html учитывает nearest и удаляет текстуры исчезнувших слоёв.
Сборка §27 из git write-tree в $R/concept2. node tools/bake_concept.js --check и node tools/shader_budget.js --all OK, 118 → 5 векторов, 4312 → 670 токенов, 9922 → 307 loop load на шкалу, 0 → 3 чтения текстуры. node bench/startup.js dist/jitters_cluster concept 3 под BENCH_NODE="$R/node8": pixels 666/602/577, both 667/610/609 мс, pending 0. При keepStrip расход 3031472 → 9373200 байт, с нижней строкой 3.1 → 10.0 MiB из 16. PREVIOUS_START=1 bash ../run-audit 19102 concept2-test replay concept: 182 тика/6 с, gap 33.013/34.223/40.597/42.387 мс, peak 0. Число тиков не доказывает FPS.
PREVIOUS_START=1 bash ../see 19102 cf, python3 "$R/compare.py" cf, встроенный page.html, Chromium SwiftShader, вход (км/ч,rpm) 0/0,115/3600,280/7000. На верхних 660 строках средняя абсолютная разница RGB 0.043/0.133/0.218 из 255, доля пикселей с разницей >30 хотя бы в одном канале 0.010/0.131/0.264%. После первой версии уточнена окраска звёзд. Это близкая аппроксимация. Снимки вне git. bench/concept.js сначала ожидал fs в /scene, этот endpoint исключает шейдер, исправлен тест. bash ../ct (команды в bench/README.md): cap 8, modern/old, reconnect и список OK, 5 MiB → Returning to BMW, нет слоёв. Физическая причина #17 неизвестна. Далее полный аудит и стресс.

## 30. 2026-12-19 · test/concept-audit · c8f2cc6ac150eb5efa9900e56825d398c9ae5207 → a6b915a56f650eb605c15ca982e39d31842d1cb7

После §29 проверил гипотезу, что стенд пропускает частично отрисованные темы и потерю подписки. В исходном стресс-тесте при лимите 8 слоёв Corsa могла пройти с 12 из 32. При прямом отказе новый тест refused до исправления дошёл до таймаута после двух повторов, приложение продолжало слать данные по отвергнутым ссылкам. [Zeiger](https://github.com/Jitters0/JittersCluster/blob/a6b915a56f650eb605c15ca982e39d31842d1cb7/shared/z_hud.js#L1438) через z_engine и HudApp._panelFailed освобождает незавершённую панель после 1500 мс явного ожидания ресурса или исчерпания двух попыток при отказе. Штатный parked не участвует. [Клиент](https://github.com/Jitters0/JittersCluster/blob/a6b915a56f650eb605c15ca982e39d31842d1cb7/shared/z_cluster_render_client.js#L269) убирает отклонённые слои и отложенные кадры. Список недавних отказов ограничен 128 ссылками. При отказе возможны ответы на уже отправленные сообщения. Оба режима теперь возвращают BMW и позволяют снова выбрать M Dials.

[watch](https://github.com/Jitters0/JittersCluster/blob/a6b915a56f650eb605c15ca982e39d31842d1cb7/kit/runtime/signals.js#L53) проверяет локальный isAvailable при существующем периодическом чтении с onUnavailable. node bench/signals-order.js до изменения падал на пропущенном отключении (true !== false), теперь проходят тихая потеря и возврат поставщика, ошибка подписки, поздние ответы и shutdown. Новых регистраций нет. Уставку на X3 это не подтверждает.

В журнале были пропуски символов, в том числе Night и E36. Исправлены поля передач, температуры, расстояния и единиц в 10 дополнительных layouts, проверка наличия глифа перед выбором шрифта в shared/hud.js, согласован tools/gen_highway.py. На E36 положительная температура на LCD без знака плюс. bench/runtime-cleanup.js проверяет наборы символов. Убраны неиспользуемые переменные и импорты в kit, tools, неработающий путь прогноза погоды встроенного Zeiger и лишняя настройка. Сохранены заглушки старых токенов. При проверке обнаружил конфликт имён с существующим _overLimit, переименовал в _layerLimitReached до коммита. Первая проверка mph ошибочно использовала соседние деления. Для 130 км/ч правильный участок 75–90 mph и округлённая координата 1176.5. Исправил ожидание bench/concept.js, шкала не менялась.

Воспроизведение из корня по блоку CLUSTER_HANDOFF.md для a6b915a, отдельный BENCH_DATA на каждый сценарий. Сборки python3 kit/tools/build.py jitters_cluster и jitters_cruise в чистом архиве с внешним SDK, TGZ/MGU обеих готовы локально. diff -qr --exclude=__pycache__ для apps, shared, kit, tools и bench/concept.js совпал с проверенными исходниками. ESLint 8.57.1 (bash -e "$R/full-lint" локально, раздельно Node и browser, для сгенерированного mgu-gfx-wasm.js только node --input-type=module --check) охвачено 127 JS. Проверены синтаксис 10 Python, 821 JSON и bash -n для двух скриптов. Node 8 --check на 115 JS в пакетах, 58 модулей runtime-cleanup, cruise, signals-order, motion, cruise-catalog (8 полей) и cruise-sources OK. python3 bench/check-shaders.py с Chromium SwiftShader связал 90 программ WebGL. Системная компиляция на G30 не проверена.

run_cluster_case stress 70 12 прошёл 51 вариант тем без калибровок, всего 70 выборов и 12 разрывов M Dials. В журнале нет no glyph, TypeError, refused или Returning. Отдельно stress limited (BENCH_LAYER_CAP=8) и stress refused (BENCH_CLIENT_LAYERS=8), windows и media прошли. windows old, partial с BENCH_NEEDLE_MS=30000 (возврат через 5056 мс) и 40 с cruise-sources real также проверены перед последней поправкой обработки отказов Zeiger. Это реальные таймеры и синтетические данные. Concept с BENCH_LAYER_CAP=8 на обоих вариантах renderer прошёл проверку показаний, списка, reconnect и Off. При BENCH_PIXEL_MIB=5 слоёв не осталось. node bench/startup.js dist/jitters_cluster concept 5 дал both 576/627/521/776/767 мс, m5 3 дал 788/802/749 мс, pending 0. Учитывается готовность ресурсов по протоколу в новом процессе, кэш ОС может оставаться тёплым.

BENCH_LAYER_CAP=8 run_cluster_case stress variants OK, 12 сочетаний M Dials (M5/X3M/X5M, us/metric, полоса включена или выключена), 24–27 слоёв. Последовательно run_cluster_case concept30 в архивах c8f2cc6 и a6b915a при fast, фикстура [replay.js](https://github.com/Jitters0/JittersCluster/blob/a6b915a56f650eb605c15ca982e39d31842d1cb7/bench/replay.js#L15). Длинный интервал строго больше 50 мс. Перцентили p50/p95/p99/max в мс.

|Сборка|Тики|Длительность JS|Интервал JS|>50|Сообщений и записей на тик|Байт/с|Записей/с|blocked/drain, rebuild/connect|peak, RSS MiB|
|---|---:|---|---|---:|---|---:|---:|---|---|
|c8f2cc6|237|1.421/17.581/45.219/90.263|125.004/145.699/230.988/244.863|234|2.86 и 1.98|134310|16|145/143, 3/5|0, 93|
|a6b915a|905|0.813/3.156/5.818/29.487|32.997/34.711/40.857/96.190|6|1.86 и 1.28|154163|39|247/160, 3/5|0, 110|

События включают загрузку и принудительный разрыв после окна. Из шести пауз новой версии 3 до 60 мс, 1 до 75, затем 79.66 и 96.19 мс. В худшей 4.51 мс внутри вызова. В другом прогоне 888 тиков, интервалы 33.010/36.850/70.935/98.686, 17 пауз. При параллельной нагрузке ранее было 899, 33.002/35.441/43.177/175.948, 6 пауз. Предел 100 мс не гарантирован. Быстрее за счёт снятия старого ограничения при render_state и подготовки геометрии. Трафик и память выросли. Это эмуляция без измерения частоты показа. DoD на стенде пройден, следующий шаг только с реальными логами G30, сверить ресурсы и этап отказа в shared/hud.js _panelFailed. Версию не менял, публикации в Store нет. git ls-remote origin refs/heads/main перед публикацией дал 3dac093.
