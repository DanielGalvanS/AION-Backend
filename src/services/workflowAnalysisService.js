/**
 * Servicio para analizar workflow de Jira
 * Procesa changelog de issues para calcular métricas y detectar bottlenecks
 */

/**
 * Mapeo de estados equivalentes (español ↔ inglés)
 * Para manejar workflows que cambiaron de idioma
 */
const STATE_EQUIVALENTS = {
    // Español → Inglés
    'Tareas por hacer': ['To Do', 'TODO', 'Backlog'],
    'Por hacer': ['To Do', 'TODO'],
    'En curso': ['In Progress', 'In Development'],
    'En progreso': ['In Progress'],
    'En revisión': ['In Review', 'Code Review'],
    'Revisión': ['Review', 'In Review'],
    'Hecho': ['Done', 'Closed', 'Finalizado'],
    'Completado': ['Done', 'Completed', 'Finalizado'],
    'Cerrado': ['Closed', 'Done'],
    'Finalizado': ['Done', 'Closed', 'Hecho', 'Completado'],  // ← NUEVO

    // Inglés → Español
    'To Do': ['Tareas por hacer', 'Por hacer'],
    'Backlog': ['Tareas por hacer'],
    'In Progress': ['En curso', 'En progreso'],
    'In Review': ['En revisión', 'Revisión'],
    'Code Review': ['En revisión'],
    'Done': ['Hecho', 'Completado', 'Cerrado', 'Finalizado'],  // ← ACTUALIZADO
    'Closed': ['Cerrado', 'Hecho', 'Finalizado']               // ← ACTUALIZADO
};

/**
 * Verifica si dos estados son equivalentes
 */
function areStatesEquivalent(state1, state2) {
    const s1 = state1.trim();
    const s2 = state2.trim();

    // Comparación exacta
    if (s1 === s2) return true;

    // Buscar en mapeo de equivalencias
    const equivalents1 = STATE_EQUIVALENTS[s1] || [];
    const equivalents2 = STATE_EQUIVALENTS[s2] || [];

    // Verificar si s2 está en las equivalencias de s1
    if (equivalents1.includes(s2)) return true;

    // Verificar si s1 está en las equivalencias de s2
    if (equivalents2.includes(s1)) return true;

    return false;
}

/**
 * Analiza el workflow de un proyecto en Jira
 * @param {Array} issues - Issues con changelog expandido
 * @returns {Object} Datos del workflow (nodes, edges, metrics)
 */
export function analyzeWorkflow(issues) {
    console.log(`Analizando workflow de ${issues.length} issues...`);

    // 1. Procesar changelog de todos los issues
    const timelines = issues.map(issue => ({
        issueKey: issue.key,
        timeline: calculateStateTimings(issue)
    }));

    // 2. Agregar por estado
    const stateMap = aggregateByState(timelines, issues);

    // 3. Construir nodos (pasamos issues para calcular current count)
    const nodes = buildNodes(stateMap, issues);

    // 4. Construir edges (transiciones)
    const edges = buildEdges(timelines);

    // 5. Ordenar nodos por flujo del workflow (topological sort)
    const orderedNodes = orderNodesByWorkflow(nodes, edges);

    // 6. Detectar bottlenecks
    detectBottlenecks(orderedNodes, issues);

    // 7. Calcular métricas generales
    const metrics = calculateMetrics(issues);

    return {
        nodes: orderedNodes,
        edges,
        metrics,
        totalIssues: issues.length
    };
}

/**
 * Calcula el tiempo que un issue estuvo en cada estado
 * @param {Object} issue - Issue de Jira con changelog
 * @returns {Array} Timeline con {state, from, to, durationHours}
 */
function calculateStateTimings(issue) {
    const timeline = [];

    // Fecha de creación
    const created = new Date(issue.fields.created);

    // Obtener changelog
    const changelog = issue.changelog?.histories || [];

    // Filtrar solo cambios de status
    const statusChanges = [];
    for (const history of changelog) {
        const statusItem = history.items?.find(item => item.field === 'status');
        if (statusItem) {
            statusChanges.push({
                timestamp: new Date(history.created),
                fromState: statusItem.fromString,
                toState: statusItem.toString
            });
        }
    }

    // Ordenar por timestamp
    statusChanges.sort((a, b) => a.timestamp - b.timestamp);

    // Construir timeline
    let currentState = null;
    let currentStart = created;

    for (const change of statusChanges) {
        if (currentState !== null) {
            // Cerrar estado anterior
            const duration = (change.timestamp - currentStart) / (1000 * 60 * 60); // horas
            timeline.push({
                state: currentState,
                from: currentStart,
                to: change.timestamp,
                durationHours: duration
            });
        }

        currentState = change.toState;
        currentStart = change.timestamp;
    }

    // Estado final (actual)
    const finalState = currentState || issue.fields.status.name;
    const now = new Date();
    const duration = (now - currentStart) / (1000 * 60 * 60);

    timeline.push({
        state: finalState,
        from: currentStart,
        to: now,
        durationHours: duration
    });

    return timeline;
}

/**
 * Agrega timeline por estado
 */
function aggregateByState(timelines, issues) {
    const stateMap = new Map();

    for (let i = 0; i < timelines.length; i++) {
        const { issueKey, timeline } = timelines[i];
        const issue = issues[i];

        for (const entry of timeline) {
            const state = entry.state;

            if (!stateMap.has(state)) {
                stateMap.set(state, {
                    times: [],
                    issues: [],
                    visits: 0
                });
            }

            const stateData = stateMap.get(state);
            stateData.times.push(entry.durationHours);
            stateData.visits += 1;

            // Agregar issue (sin duplicados)
            if (!stateData.issues.find(i => i.key === issueKey)) {
                stateData.issues.push({
                    key: issueKey,
                    summary: issue.fields.summary,
                    assignee: issue.fields.assignee?.displayName || 'Unassigned',
                    priority: issue.fields.priority?.name || 'None'
                });
            }
        }
    }

    return stateMap;
}

/**
 * Construye nodos del grafo
 * @param {Map} stateMap - Mapa con datos agregados por estado
 * @param {Array} issues - Issues originales para calcular estado actual
 */
function buildNodes(stateMap, issues) {
    const nodes = [];

    // 🔍 DEBUG: Ver todos los estados actuales de los issues
    console.log('\n=== DEBUG: Estados actuales de todos los issues ===');
    const currentStates = issues.map(issue => ({
        key: issue.key,
        currentStatus: issue.fields.status.name
    }));
    console.log('Issues con sus estados actuales:', JSON.stringify(currentStates, null, 2));
    console.log('Total de issues recibidos:', issues.length);

    // 🆕 NUEVO: Agregar estados actuales que no estén en el stateMap
    // Esto captura estados donde los issues nunca han tenido transiciones
    const allCurrentStatusNames = new Set(issues.map(i => i.fields.status.name));

    for (const statusName of allCurrentStatusNames) {
        if (!stateMap.has(statusName)) {
            console.log(`⚠️ Encontrado estado actual sin historial: "${statusName}"`);
            stateMap.set(statusName, {
                times: [0], // Sin tiempo histórico
                issues: [],
                visits: 0
            });
        }
    }

    for (const [stateName, data] of stateMap.entries()) {
        const times = data.times;
        const avgTime = times.reduce((a, b) => a + b, 0) / times.length;
        const medianTime = calculateMedian(times);

        // 🆕 NUEVO: Calcular cuántos issues están ACTUALMENTE en este estado
        // Usar función de equivalencia para manejar estados en diferentes idiomas
        const currentIssues = issues.filter(issue => {
            const issueStatus = issue.fields.status.name;
            const isEquivalent = areStatesEquivalent(issueStatus, stateName);

            // Debug detallado para cada issue
            if (isEquivalent) {
                console.log(`    ✓ Issue ${issue.key}: status="${issueStatus}" matches node="${stateName}"`);
            }

            return isEquivalent;
        });

        const currentIssueCount = currentIssues.length;

        // 🔍 DEBUG: Mostrar qué encontramos para cada estado
        console.log(`\n📊 Estado: "${stateName}"`);
        console.log(`  - Issues históricos (pasaron por aquí): ${data.issues.length}`);
        console.log(`  - Issues actuales (están ahora): ${currentIssueCount}`);
        if (currentIssueCount > 0) {
            console.log(`  - Keys de issues actuales:`, currentIssues.map(i => `${i.key} (${i.fields.status.name})`));
        } else {
            console.log(`  - ⚠️ No hay issues actualmente en este estado`);
        }

        // 🆕 NUEVO: Obtener todos los issues actuales (no solo top 5)
        const currentIssuesData = currentIssues.map(issue => ({
            key: issue.key,
            summary: issue.fields.summary,
            assignee: issue.fields.assignee?.displayName || 'Unassigned',
            priority: issue.fields.priority?.name || 'None'
        }));

        nodes.push({
            id: stateName,
            name: stateName,
            category: categorizeState(stateName),
            avgTimeHours: Math.round(avgTime * 10) / 10,
            medianTimeHours: Math.round(medianTime * 10) / 10,
            issueCount: data.issues.length,              // Histórico: total que pasaron
            currentIssueCount: currentIssueCount,        // 🆕 NUEVO: actualmente en este estado
            visitCount: data.visits,
            issues: currentIssuesData.slice(0, 10),      // Top 10 actuales para tooltips
            allCurrentIssues: currentIssuesData,         // 🆕 NUEVO: todos los actuales
            isBottleneck: false  // Se calculará después
        });
    }

    return nodes;
}

/**
 * Construye edges (transiciones)
 */
function buildEdges(timelines) {
    const transitionMap = new Map();

    for (const { timeline, issueKey } of timelines) {
        for (let i = 0; i < timeline.length - 1; i++) {
            const from = timeline[i].state;
            const to = timeline[i + 1].state;
            const key = `${from}→${to}`;

            if (!transitionMap.has(key)) {
                transitionMap.set(key, {
                    source: from,
                    target: to,
                    count: 0,
                    issues: []
                });
            }

            const transition = transitionMap.get(key);
            transition.count += 1;
            transition.issues.push(issueKey);
        }
    }

    const edges = [];
    for (const [key, data] of transitionMap.entries()) {
        edges.push({
            source: data.source,
            target: data.target,
            transitionCount: data.count,
            issues: data.issues.slice(0, 10) // Max 10
        });
    }

    return edges;
}

/**
 * Detecta bottlenecks usando desviación estándar
 */
function detectBottlenecks(nodes, issues) {
    const times = nodes.map(n => n.avgTimeHours).filter(t => t > 0);

    if (times.length < 2) return;

    // Calcular media y desviación estándar
    const mean = times.reduce((a, b) => a + b, 0) / times.length;
    const variance = times.reduce((sum, t) => sum + Math.pow(t - mean, 2), 0) / times.length;
    const stdDev = Math.sqrt(variance);

    // Marcar bottlenecks (tiempo > mean + 1.5*stdDev)
    const threshold = mean + 1.5 * stdDev;

    for (const node of nodes) {
        const isSlowState = node.avgTimeHours > threshold;
        const hasSignificantWork = node.issueCount >= 3;

        if (isSlowState && hasSignificantWork) {
            node.isBottleneck = true;
            node.bottleneckSeverity = 'high';
            node.bottleneckScore = Math.round(((node.avgTimeHours - mean) / stdDev) * 10) / 10;
        }
    }
}

/**
 * Calcula métricas generales del workflow
 */
function calculateMetrics(issues) {
    let completedIssues = 0;
    let totalCycleTime = 0;

    for (const issue of issues) {
        const status = issue.fields.status.name.toLowerCase();

        if (status.includes('done') || status.includes('closed') || status.includes('resolved')) {
            completedIssues++;

            // Calcular cycle time (created → resolved)
            if (issue.fields.resolutiondate) {
                const created = new Date(issue.fields.created);
                const resolved = new Date(issue.fields.resolutiondate);
                const cycleTimeDays = (resolved - created) / (1000 * 60 * 60 * 24);
                totalCycleTime += cycleTimeDays;
            }
        }
    }

    const avgCycleTime = completedIssues > 0
        ? Math.round((totalCycleTime / completedIssues) * 10) / 10
        : 0;

    const completionRate = issues.length > 0
        ? Math.round((completedIssues / issues.length) * 100)
        : 0;

    return {
        totalIssues: issues.length,
        completedIssues,
        avgCycleTime,
        completionRate,
        throughput: Math.round(completedIssues / 4) // aproximado por semana
    };
}

/**
 * Categoriza un estado en: todo, in_progress, done, blocked
 * Soporta estados en español e inglés
 */
function categorizeState(stateName) {
    const lower = stateName.toLowerCase();

    // DONE - Terminado
    if (
        lower.includes('done') ||
        lower.includes('closed') ||
        lower.includes('resolved') ||
        lower.includes('finalizado') ||
        lower.includes('completado') ||
        lower.includes('hecho') ||
        lower.includes('cerrado')
    ) {
        return 'done';
    }

    // IN PROGRESS - En progreso
    if (
        lower.includes('progress') ||
        lower.includes('review') ||
        lower.includes('testing') ||
        lower.includes('qa') ||
        lower.includes('curso') ||        // "En curso"
        lower.includes('progreso') ||     // "En progreso"
        lower.includes('desarrollo') ||   // "En desarrollo"
        lower.includes('revisión') ||     // "En revisión"
        lower.includes('revision') ||     // "En revision" (sin tilde)
        lower.includes('pruebas')         // "En pruebas"
    ) {
        return 'in_progress';
    }

    // BLOCKED - Bloqueado
    if (
        lower.includes('blocked') ||
        lower.includes('waiting') ||
        lower.includes('hold') ||
        lower.includes('bloqueado') ||
        lower.includes('espera') ||
        lower.includes('pendiente')
    ) {
        return 'blocked';
    }

    // TODO - Por hacer (default)
    return 'todo';
}

/**
 * Calcula la mediana de un array
 */
function calculateMedian(arr) {
    if (arr.length === 0) return 0;

    const sorted = [...arr].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);

    return sorted.length % 2 === 0
        ? (sorted[mid - 1] + sorted[mid]) / 2
        : sorted[mid];
}

/**
 * Ordena los nodos según el flujo real del workflow usando topological sort
 * @param {Array} nodes - Lista de nodos
 * @param {Array} edges - Lista de transiciones (edges)
 * @returns {Array} Nodos ordenados según el flujo
 */
function orderNodesByWorkflow(nodes, edges) {
    if (nodes.length === 0) return nodes;

    // 1. Construir grafo de dependencias (estado → estados siguientes)
    const graph = new Map();
    const inDegree = new Map(); // Cuántas transiciones entran a cada estado

    // Inicializar
    for (const node of nodes) {
        graph.set(node.id, []);
        inDegree.set(node.id, 0);
    }

    // Construir grafo desde edges
    for (const edge of edges) {
        const from = edge.source;
        const to = edge.target;

        if (graph.has(from) && graph.has(to)) {
            graph.get(from).push(to);
            inDegree.set(to, inDegree.get(to) + 1);
        }
    }

    // 2. Topological Sort (Kahn's algorithm)
    const result = [];
    const queue = [];

    // Encontrar nodos sin dependencias entrantes (estados iniciales)
    for (const [nodeId, degree] of inDegree.entries()) {
        if (degree === 0) {
            queue.push(nodeId);
        }
    }

    // Si no hay estados iniciales, usar el primero por categoría
    if (queue.length === 0) {
        const todoNodes = nodes.filter(n => n.category === 'todo');
        if (todoNodes.length > 0) {
            queue.push(todoNodes[0].id);
        } else {
            queue.push(nodes[0].id);
        }
    }

    const visited = new Set();

    while (queue.length > 0) {
        const current = queue.shift();

        if (visited.has(current)) continue;
        visited.add(current);

        const node = nodes.find(n => n.id === current);
        if (node) {
            result.push(node);
        }

        // Agregar estados siguientes
        const neighbors = graph.get(current) || [];
        for (const neighbor of neighbors) {
            if (!visited.has(neighbor)) {
                queue.push(neighbor);
            }
        }
    }

    // 3. Agregar nodos no visitados (estados aislados) al final, por categoría
    const unvisited = nodes.filter(n => !visited.has(n.id));

    if (unvisited.length > 0) {
        const categoryOrder = ['todo', 'in_progress', 'blocked', 'done'];

        unvisited.sort((a, b) => {
            const indexA = categoryOrder.indexOf(a.category);
            const indexB = categoryOrder.indexOf(b.category);
            return indexA - indexB;
        });

        result.push(...unvisited);
    }

    console.log('\n📊 ORDEN FINAL DE NODOS (topological sort):');
    console.log(result.map((n, i) => `  ${i + 1}. ${n.name} (${n.category})`).join('\n'));

    return result;
}
