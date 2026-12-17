Прочитай CLUSTER_IMPROVEMENT_PLAN.md и последнюю секцию CLUSTER_WORKLOG.md.
Запусти git status --short && git log -3 и node bench/server.js (localhost:8078).
Начни здесь — bench/run-app.js — instrument real ticks and socket writes

test/cluster-render-30fps от 5683ba6e756f36d63404d714bf66eda8ad2b2d43. Main не трогать.
Проверенная реализация на момент записи 5683ba6e756f36d63404d714bf66eda8ad2b2d43. Этап 0. Источники и сверка вложений по SHA-256 в §0. Вне клона ../.cluster-research/inputs. Для bench достаточно stub, для пакета только SDK x_call.
Результаты, команды и открытые ограничения по этапам ниже. Аппаратной связи нет.
## 0 · 2026-12-17 · test/cluster-render-30fps · вход 5683ba6e756f36d63404d714bf66eda8ad2b2d43
Гипотеза — достаточно штатного bench. git clone https://github.com/Jitters0/JittersCluster.git JittersCluster, git remote -v origin тот же HTTPS fetch/push, git status --short пуст, origin/HEAD main 1.3.18, git switch -c test/cluster-render-30fps. node bench/server.js (Node 24.22.3), curl localhost:8078/ и /scene → HTML, panel 1920x660, dist/jitters_cluster@1.3.18.tgz с BENCH_STUB, не распространять. node tools/shader_budget.js --all → exit 0. Базовый запуск пройден. Откатов нет.
В ../.cluster-research/inputs SHA256 someip-interfaces.json 645b929b273197df927dd45d958e82c823a3f1f843f71587baaba03c205c74e4 (схемы), x_call 4.25.3 3ac18809c37880ac70470cba3192bdb6fb0fe03289504098a395323ec42de0e7. tar xOf 2*.tgz javascript/app.js >app.js, node kit/tools/extract_sdk.js ../.cluster-research/inputs/app.js ../.cluster-research/inputs/oap-sdk → 0.0.0-extracted, 126 modules. Других вложений нет.
git clone --depth 1 из github.com — robertnisipeanu/idrive-apps 3572d196f8611b1d7f7c93e852e3ca80c15d8546 (cluster-render 0.9.7), robertnisipeanu/mgu-store 83185d5a3143f6ea28a81d9814ce6660f49b25db, cauliflowermossgrape/idrive7-apps 24afb6465027f4b4cb342251ae7ae306c8643086. Установленные версии неизвестны.
curl -fsSL https://github.com/sl0w-apps/gs-apps/releases/download/v1.0.30/{gs_dash%400.116.1,gs_music%400.25.1}.tgz (отдельно -o), sha256sum совпал с /repos/sl0w-apps/gs-apps/releases/tags/v1.0.30 assets.digest соответственно 9d26d138f0adc3b1e7c8e13a7a028d375cd2057cefde97c10ad432be1e0e9e3b и f6e0a8ed4e98110b72e3f9b95e68a26ca527e90f183a567391596c1df9ce341d. tar -tzf → 197/58 JS. Только статическое чтение. Следом baseline.

