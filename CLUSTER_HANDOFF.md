Прочитай CLUSTER_IMPROVEMENT_PLAN.md и §6 CLUSTER_WORKLOG.md.
Запусти git status --short && git log -3, затем BENCH_TRACE=/tmp/jc-ticks node bench/server.js.
Начни с shared/hud.js _nativeList и shared/cruise.js takeDisplay, если появятся реальные status и DDS2 с G01.

## Проверенная точка
Только test/cluster-render-30fps. Не трогать main, его канал Store и служебные настройки renderer. База 5683ba6e756f36d63404d714bf66eda8ad2b2d43. Код [6497156767a03ec0855b0e6cbef21272e81d47a8](https://github.com/Jitters0/JittersCluster/tree/6497156767a03ec0855b0e6cbef21272e81d47a8), документация отдельным коммитом. Jitters Test 1.3.19, jitters_test, JCT1, другое имя пакета, UUID, папка настроек и heartbeat, без автозапуска. По умолчанию Off, byMode false, demo off, keepStrip true. Пресет Fast выбирается отдельно. Меню основной программы может автоматически вернуть тему при смене режима движения, поэтому её byMode тоже выключить.

## Повтор
В чистом checkout ветки, Node 24 + python3. Стенд создаёт локальные настройки и SDK-заглушку. Не передавать его dist на машину. Без BMW данных.
1. Вручную открыть http://localhost:8078 при необходимости. Во втором терминале из корня выполнить следующие команды.
```sh
node bench/coexist.js && node bench/motion.js && node bench/cruise.js && node bench/signals-order.js
node tools/shader_budget.js --all
node bench/windows.js new && node bench/media.js
curl -s -d '{"key":"keepStrip","value":false}' localhost:8078/setting
node bench/replay.js /tmp/jc-ticks
SECONDS_PER_THEME=60 node bench/replay.js /tmp/jc-ticks m5
python3 bench/browser_probe.py
```
2. Последняя команда требует python playwright и /usr/bin/chromium. Для модели Node 8 задать BENCH_NODE=/path/to/node8 при запуске сервера. Для старого hello перезапуск с BENCH_RENDERER=old и node bench/windows.js old. Для отказа с BENCH_PIXEL_MIB=4 и node bench/windows.js low. Для карты и fake reset см. §3 и §5. Без эмулятора reset не использовать.
3. Хеши вложений и версий GitHub в WORKLOG §0. Единственные исходные файлы от владельца — someip-interfaces.json 0.1.0 и x_call 4.25.3. Отдельной прошивки или AppManagement.js нет. Чистая сборка в отдельном каталоге вне клона с R равным абсолютному пути к .cluster-research, SDK уже извлечён по §0. Не коммитить SDK, каталог, dist, пакеты или приватные логи.
```sh
work=$(mktemp -d)
git archive 6497156767a03ec0855b0e6cbef21272e81d47a8 | tar -x -C "$work"
cd "$work"
ln -s "$R/inputs/oap-sdk" oap-sdk
MGU_SOMEIP_CATALOG="$R/inputs/1-someip-interfaces.json" python3 kit/tools/build.py jitters_test
mkdir usb
node "$R/mgu-store/deploy/mgu-install.js" usb-repo usb dist/jitters_test@1.3.19.tgz
```
Контрольный SHA-256 выданного tgz f41361bd095c0b9d2b6c7986236cbe979f38ccadd7db8595ae24d664fb5b3d3f. Время файлов в tar может отличаться при пересборке. Пользоваться одной копией, не менять источник main в Store.

## Одна проверка на стоянке
Автомобиль неподвижен, P и стояночный тормоз. В основной программе отключить выбор по режиму и выбрать Off. Распаковать ZIP на пустой USB с папкой mgu-repo в корне. В Store выбрать USB и установить только Jitters Test 1.3.19. Убедиться в названии и версии. Выбрать Fast и M Dials. Коротко запустить встроенный Play demo, остановить его. Оценить движение стрелок, отсутствие чёрных кадров, нижнюю полосу и штатные уведомления. На подключённом Bluetooth или CarPlay прокрутить правое колесо, подтвердить один трек, проверить один переход и повторно открыть список. Перейти на Highway. Без уставки не должно быть активного круиза. Не активировать DCC ради проверки. При перекрытии, зависании, двойном действии или ложных данных закончить тест. Выбрать Off в Jitters Test, при необходимости отключить или удалить только его через Store. Сначала убедиться, что вернулась штатная приборка. Не проводить тест в движении.

## Открыто
Нет BMW или аппаратного стенда. Пройденные модели и цифры в WORKLOG. В первую очередь сопоставить с реальными hello/status и наличием 0x202/0x1000351 именно у G01, затем отдельно проверить DDS2 в имеющейся пассивной записи. Отсутствие слота нельзя компенсировать догадкой о координатах. Звонки, счёт команд, 30 видимых FPS, поведение G30 #17, доступность DDS2, штатный HUD, установку и ACL автомобиля стенд не подтверждает. Не менять renderer ради теста.

Краткий итог контрольного повтора Fast на Node 24 — M Dials 181 тик за 6 s вместо 152, p95 34.41 вместо 74.52 ms, 3 вместо 55 длинных интервалов. Chromium SwiftShader показывал только 1.27 компоновки canvas в секунду. На Node 8.16.2 прошли windows, media и m5 → Corsa → m5 с точным содержимым пакета. Цена опроса renderer — дополнительные записи на лёгких темах. Тестовый пакет и историю не публиковать в основном канале.
