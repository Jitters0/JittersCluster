Прочитай CLUSTER_IMPROVEMENT_PLAN.md и последнюю секцию CLUSTER_WORKLOG.md.
Запусти git status --short && git log -3 и node bench/server.js (localhost:8078).
Начни здесь — shared/hud.js _rebuildInner — fail safely on partial scenes

test/cluster-render-30fps от 5683ba6e756f36d63404d714bf66eda8ad2b2d43. Main не трогать.
Проверенная реализация на момент записи f86f43c911ad77ee1ba8191924d902fa0b6605eb. Этап 1. Источники и сверка вложений по SHA-256 в §0. Вне клона ../.cluster-research/inputs. Для bench достаточно stub, для пакета только SDK x_call.
Результаты, команды и открытые ограничения по этапам ниже. Аппаратной связи нет.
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

