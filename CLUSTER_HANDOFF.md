Прочитай начало CLUSTER_IMPROVEMENT_PLAN.md и §15 CLUSTER_WORKLOG.md.
Запусти git status -sb && git log -3 --oneline и сверь ветку test/native-media-windows.
Начни с apps/jitters_grid/main.js и штатного меню kit/tools/build.py build_ui.

База и последний проверенный исходный код [8a354fa](https://github.com/Jitters0/JittersCluster/tree/8a354fa4ca9bec05ff62cb93f607034153508382), JittersCluster 1.3.19, проверка статическая. Не трогать main, основное приложение, FPS, круиз, renderer и канал Store. Старый jitters_test удалён. Ветка новая. SDK из x_call 4.25.3 и каталог в ../.cluster-research/inputs по §0. Не коммитить их. Проверить сборку python3 kit/tools/build.py jitters_grid и node bench/server.js jitters_grid. Для выдачи собрать заново с настоящим SDK отдельно от bench. Ограничение — нет фото с метками и подтверждённого признака звонка в KOMBI.
