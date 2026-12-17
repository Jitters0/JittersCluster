> **17.12.2026: тестовое приложение удалено.** Проверенный на машине код Jitters TEST 1.3.22 выпущен в main как JittersCluster 1.3.19 (см. CLUSTER_WORKLOG.md §14). Указания ниже про отдельную ветку и jitters_test устарели.

Прочитай CLUSTER_IMPROVEMENT_PLAN.md и §11 CLUSTER_WORKLOG.md, сверь git status --short и git log -3.
Запусти node bench/startup.js dist/jitters_test m5 5 после сборки в отдельном каталоге по инструкции ниже.
Начни с shared/hud.js _shownTiming. Сопоставь hello, разницу shown шкал и стрелок и момент reveal с пассивным журналом BMW, если он появится.

## Точка входа

Только ветка test/cluster-render-30fps. Не трогать main, штатный канал Store, renderer, блокировки и watchdog. Исходная база 5683ba6e756f36d63404d714bf66eda8ad2b2d43, начало продолжения a13a497. Единственный актуальный кандидат — [0e4f8eacb2bc20008696a901bcc31fae07261237](https://github.com/Jitters0/JittersCluster/tree/0e4f8eacb2bc20008696a901bcc31fae07261237), Jitters Test 1.3.20. Последующий отчёт и дополнительные тесты не меняют пакет. Отдельные jitters_test, JCT1, UUID, heartbeat и папка настроек, autostart false, byMode false, keepStrip true, demo off, тема Off. Обновляет прошлую Jitters Test, можно установить рядом с основной JittersCluster. Не включать обе темы одновременно.

Пакет в ZIP Jitters-Test-1.3.20-0e4f8ea-USB.zip. SHA256 ZIP 947bf5582948c81870d6a9d9cae4dc416cc473594045fb7ce063d6c5d6d64ffb. Внутренний jitters_test@1.3.20.tgz имеет SHA256 bc4404f4cd6bd7f6a8bcf7fe2d6b7c6549dddd9e70788302ee3122083d62725b. Метки времени tar могут отличаться при пересборке.

## Воспроизведение

Вне клона задать R абсолютным путём к .cluster-research. См. §0 для хешей двух входов и способа извлечь oap-sdk из x_call 4.25.3. Нужны someip-interfaces.json 0.1.0, Node 24.22.3, Linux Node 8.16.2 как $R/node8 и python3. Upstream cluster-render 0.9.7 3572d196, mgu-store 83185d5a. Это эталоны, версии на машине неизвестны. Не переносить в git SDK, приватные файлы, каталоги, dist, логи или персональные данные.

```sh
work=$(mktemp -d)
git archive 0e4f8eacb2bc20008696a901bcc31fae07261237 | tar -x -C "$work"
cd "$work"
ln -s "$R/inputs/oap-sdk" oap-sdk
MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" python3 kit/tools/build.py jitters_test
mkdir usb
node "$R/mgu-store/deploy/mgu-install.js" usb-repo usb dist/jitters_test@1.3.20.tgz
export BENCH_NODE=$R/node8 BENCH_STAGE=$work/dist/jitters_test
node bench/startup.js dist/jitters_test m5 5
BENCH_UNITS=metric node bench/startup.js dist/jitters_test m5 3
BENCH_NEEDLE_MS=3000 node bench/startup.js dist/jitters_test m5 1
node bench/coexist.js && node bench/gallery.js && node bench/motion.js && node bench/cruise.js && node bench/signals-order.js
node tools/shader_budget.js --all
BENCH_TRACE=$work/ticks BENCH_DATA=$(mktemp -d) SCREEN_DIR=$(mktemp -d) node bench/server.js
```

Во втором терминале из того же work выполнить node bench/windows.js new, node bench/media.js, затем SECONDS_PER_THEME=60 node bench/replay.js "$work/ticks" m5. Для проверки отказа перезапустить сервер с BENCH_NEEDLE_MS=30000 и выполнить node bench/partial.js. Для нагрузки отдельный чистый сервер с BENCH_CLOSED=1, node bench/stress.js variants и node bench/stress.js 500 100. Синтетические фикстуры уже внутри bench. Дополнительные проверки heap-probe и needle-hour находятся в отчётном коммите, команды в §11. Обычный node bench/server.js в checkout без SDK создаёт заглушку. Такой dist нельзя ставить на машину.

## Что подтверждено

На протокольном стенде у 1.3.19 воспроизведён поэтапный показ при задержке стрелок. В 1.3.20 при render_state 1 для M Dials используется прозрачная подготовка до всех shown и отправки первых текстур. При +3 с стрелки и шкалы стали доступны в одной пробе. При +30 с приложение отдало панель через 5,01 с. 500 выборов, 100 обрывов, штатная полоса, Check Control, отказ по памяти, модель списка KOMBI и DDS2 прошли. Цифры и ограничения в §11. На старом hello сохраняется загрузочная анимация, при её отключении возможен раздельный показ. RSS при экстремальных переключениях достигал 322,5 МиБ. Физический одновременный показ, отсутствие чёрных кадров, 30 видимых FPS, G30 #17, установку и совместимость BMW стенд не подтверждает.

## Один сценарий на стоянке

Только на неподвижной машине в P со стояночным тормозом. В основной программе выключить смену по режиму и выбрать Off. Распаковать ZIP на пустой USB с mgu-repo в корне. В MGU Store выбрать USB, установить только Jitters Test, сверить 1.3.20. Выбрать Fast, км/ч и M Dials, проверить время от выбора до появления обеих шкал и стрелок, видимость штатной полосы и уведомлений. Коротко запустить и остановить Play demo. На Bluetooth или CarPlay прокрутить правое колесо, подтвердить один трек и снова открыть список. Перейти на Highway, без данных круиз и уставка должны отсутствовать. Не активировать круиз ради проверки. При появлении по частям, чёрном экране, пропавшей штатной информации, двойной команде или ложных показаниях закончить проверку. Выбрать Off в Jitters Test, убедиться в возврате BMW. При необходимости отключить или удалить только Jitters Test через Store. Не проверять в движении.

## Если понадобится продолжение

В Settings → Log искать startup, cluster-render ready, panel build m5, M Dials shown ms speed/rpm, needles, reveal sent и Returning to BMW. При большом времени до hello смотреть запуск сервиса и loss guard, при задержке после hello — состояние каждого ref и budget, при одновременных shown и разрыве на экране — нативную компоновку. Не уменьшать защитные интервалы. Проверить пассивные status для 0x202/0x1000351 G01 в shared/hud.js _nativeList и доступность функционального снимка DisplayDataServer2/1 в shared/cruise.js takeDisplay. Статусы звонков, реальные команды руля и активное DCC/ACC на машине не подтверждены. Не подставлять скорость автомобиля или данные XAD и не выдумывать прямоугольник для списка.
