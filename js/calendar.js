// =====================================================
// DONEE - CALENDÁRIO
// =====================================================

protegerPagina();

const usuario = obterUsuarioLogado();
if (!usuario) { window.location.href = "login.html"; }

const sidebarUserName = document.getElementById("sidebarUserName");
if (usuario && sidebarUserName) { sidebarUserName.textContent = usuario.nome; }

const calBody = document.getElementById("calBody");
const calTitle = document.getElementById("calTitle");
const calStats = document.getElementById("calStats");
const calModal = document.getElementById("calModal");
const calModalContent = document.getElementById("calModalContent");

let tasks = obterTarefasUsuario();
let view = "week";
let current = new Date();
current.setHours(0, 0, 0, 0);
let mobileSelectedDate = null;

const HOURS = Array.from({ length: 18 }, (_, i) => i + 6); // 06h - 23h
const DOW = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

// ---------- utilidades ----------
const calendarLocale = () => window.doneeLocale
    ? window.doneeLocale()
    : ({ en: "en-US", es: "es-ES" }[localStorage.getItem("donee_language")] || "pt-BR");
const pad = n => String(n).padStart(2, "0");
const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const todayISO = () => iso(new Date());
const esc = t => { const d = document.createElement("div"); d.textContent = t == null ? "" : t; return d.innerHTML; };
const hourOf = t => (t ? parseInt(t.split(":")[0], 10) : 0);
const prioClass = p => (p === "high" || p === "alta" ? "high" : p === "low" || p === "baixa" ? "low" : "medium");
const prioText = c => ({ high: "Alta", medium: "Média", low: "Baixa" }[c]);

function taskStatus(task, now) {
    if (task.completed) return "done";
    if (!task.date) return "pending";

    const [year, month, day] = task.date.split("-").map(Number);
    const due = new Date(year, month - 1, day);
    if (task.time) {
        const [hours, minutes] = task.time.split(":").map(Number);
        due.setHours(hours, minutes, 0, 0);
    } else {
        due.setHours(23, 59, 59, 999);
    }

    return due < now ? "overdue" : "pending";
}

function tasksOf(dateStr) {
    const regularTasks = tasks.filter(t => !t.repeatWeekly && t.date === dateStr);
    const recurringTasks = tasks
        .filter(t => t.repeatWeekly)
        .flatMap(t => expandirTarefaSemanal(t, dateStr, dateStr));
    return [...regularTasks, ...recurringTasks]
        .sort((a, b) => (a.time || "").localeCompare(b.time || ""));
}
function counts(list, now) {
    const done = list.filter(t => t.completed).length;
    const overdue = list.filter(t => taskStatus(t, now) === "overdue").length;
    return { done, pend: list.length - done - overdue, overdue };
}
function weekStart(d) { return addDays(d, -d.getDay()); }

// ---------- persistência / XP (mesma regra da página de tarefas) ----------
function toggleTask(id, occurrenceDate) {
    tasks = tasks.map(task => {
        if (Number(task.id) !== Number(id)) return task;
        if (task.repeatWeekly) {
            const date = occurrenceDate || task.date;
            const completedDates = Array.isArray(task.completedDates) ? task.completedDates : [];
            const alreadyCompleted = completedDates.includes(date);
            adicionarXP(alreadyCompleted ? -10 : 10);
            return {
                ...task,
                completedDates: alreadyCompleted
                    ? completedDates.filter(completedDate => completedDate !== date)
                    : [...completedDates, date]
            };
        }
        const concluida = !task.completed;
        if (concluida && !task.xpConcedido) { adicionarXP(10); return { ...task, completed: true, xpConcedido: true }; }
        if (!concluida && task.xpConcedido) { adicionarXP(-10); return { ...task, completed: false, xpConcedido: false }; }
        return { ...task, completed: concluida };
    });
    salvarTarefasUsuario(tasks);
    render();
}

// ---------- componentes ----------
function taskCard(t, now) {
    const cls = taskStatus(t, now);
    const statusText = {
        done: "Concluída",
        pending: "Pendente",
        overdue: "Atrasada"
    }[cls];

    return `<button type="button" class="cal-task ${cls}" data-open="${t.id}" data-date="${t.date}">
        <span class="cal-task-time">${esc(t.time || "")}${t.completed ? " ✓" : ""}</span>
        <span class="cal-task-title">${esc(t.title)}</span>
        <span class="cal-task-status">${statusText}</span></button>`;
}

function renderStats(now) {
    const { total, completed, pending, overdue } =
        calcularEstatisticasTarefas(tasks, now);

    const box = (c, n, l) => `<div class="cal-stat ${c}"><strong>${n}</strong><span>${l}</span></div>`;
    calStats.innerHTML = box("s1", total, "Total de tarefas") + box("s2", completed, "Concluídas") +
        box("s3", pending - overdue, "Pendentes") + box("s4", overdue, "Atrasadas");
}

function renderMonth(now) {
    const first = new Date(current.getFullYear(), current.getMonth(), 1);
    const start = addDays(first, -first.getDay());
    calTitle.textContent = current.toLocaleDateString(calendarLocale(), { month: "long", year: "numeric" });
    let html = `<div class="cal-month">` + DOW.map(d => `<div class="cal-dow">${d}</div>`).join("");
    for (let i = 0; i < 42; i++) {
        const d = addDays(start, i), s = iso(d), list = tasksOf(s), c = counts(list, now);
        html += `<button type="button" class="cal-day ${d.getMonth() !== current.getMonth() ? "other" : ""} ${s === todayISO() ? "today" : ""}" data-day="${s}">
            <span class="cal-day-num">${d.getDate()}</span>
            ${c.done ? `<span class="cal-badge done">${c.done} ${c.done === 1 ? "completa" : "completas"}</span>` : ""}
            ${c.overdue ? `<span class="cal-badge overdue">${c.overdue} ${c.overdue === 1 ? "atrasada" : "atrasadas"}</span>` : ""}
            ${c.pend ? `<span class="cal-badge pend">${c.pend} ${c.pend === 1 ? "pendente" : "pendentes"}</span>` : ""}
        </button>`;
    }
    calBody.innerHTML = html + `</div>`;
}

function renderTimeGrid(days, now) {
    const isDay = days.length === 1;
    const a = days[0], b = days[days.length - 1];
    calTitle.textContent = isDay
        ? a.toLocaleDateString(calendarLocale(), { weekday: "long", day: "numeric", month: "long", year: "numeric" })
        : `${a.toLocaleDateString(calendarLocale(), { day: "numeric", month: "short" })} – ${b.toLocaleDateString(calendarLocale(), { day: "numeric", month: "short", year: "numeric" })}`;

    if (window.matchMedia("(max-width: 767px)").matches) {
        if (isDay) {
            renderMobileAgenda(a, now);
        } else {
            renderMobileWeek(days, now);
        }
        return;
    }

    const tasksByDay =
        days.map(d => tasksOf(iso(d)));

    const visibleHours =
        HOURS.filter(h => tasksByDay.some(list =>
            list.some(t => Math.min(Math.max(hourOf(t.time), 6), 23) === h)
        ));

    let html = `<div class="cal-scroll"><div class="cal-grid ${isDay ? "day" : ""}" style="grid-template-columns:56px repeat(${days.length},1fr)"><div></div>`;
    days.forEach((d, index) => {
        const c = counts(tasksByDay[index], now);
        html += `<div class="cal-head ${iso(d) === todayISO() ? "today" : ""}">${DOW[d.getDay()]}<b>${pad(d.getDate())}/${pad(d.getMonth() + 1)}</b></div>`;
    });
    visibleHours.forEach(h => {
        html += `<div class="cal-hour">${pad(h)}:00</div>`;
        days.forEach((d, index) => {
            const s = iso(d);
            const list = tasksByDay[index].filter(t => Math.min(Math.max(hourOf(t.time), 6), 23) === h);
            html += `<div class="cal-cell ${s === todayISO() ? "today" : ""}">${list.map(t => taskCard(t, now)).join("")}</div>`;
        });
    });
    calBody.innerHTML = html + `</div></div>`;
}

function mobileTaskCard(task, now) {
    const status = taskStatus(task, now);
    const category = task.category ? esc(task.category) : "Tarefa";
    const time = task.time || "--:--";
    return `<button type="button" class="cal-mobile-task ${status}" data-open="${task.id}" data-date="${task.date}">
        <span class="cal-mobile-task-time">${esc(time)}</span>
        <span class="cal-mobile-task-copy">
            <strong>${esc(task.title)}</strong>
            <small>${category}</small>
        </span>
        <span class="cal-mobile-task-status">${status === "done" ? "Concluída" : status === "overdue" ? "Atrasada" : "Pendente"}</span>
    </button>`;
}

function renderMobileWeek(days, now) {
    const dates = days.map(iso);
    const currentDate = iso(current);
    if (!mobileSelectedDate || !dates.includes(mobileSelectedDate)) {
        mobileSelectedDate = dates.includes(currentDate) ? currentDate : dates[0];
    }

    const dayStrip = days.map(d => {
        const date = iso(d);
        const active = date === mobileSelectedDate ? " active" : "";
        const today = date === todayISO() ? " today" : "";
        return `<button type="button" class="cal-mobile-day${active}${today}" data-select-day="${date}">
            <span>${DOW[d.getDay()]}</span>
            <strong>${d.getDate()}</strong>
        </button>`;
    }).join("");

    const selected = parse(mobileSelectedDate);
    const selectedTasks = tasksOf(mobileSelectedDate);
    const agenda = selectedTasks.length
        ? selectedTasks.map(task => mobileTaskCard(task, now)).join("")
        : `<p class="cal-mobile-empty">Nenhuma tarefa para este dia.</p>`;

    calBody.innerHTML = `
        <div class="cal-mobile-days">${dayStrip}</div>
        <section class="cal-mobile-agenda">
            <div class="cal-mobile-agenda-head">
                <div>
                    <span>Agenda</span>
                    <h3>${selected.toLocaleDateString(calendarLocale(), { weekday: "long", day: "numeric", month: "long" })}</h3>
                </div>
                <strong>${selectedTasks.length}</strong>
            </div>
            <div class="cal-mobile-task-list">${agenda}</div>
        </section>`;
}

function renderMobileAgenda(day, now) {
    const date = iso(day);
    const list = tasksOf(date);
    const agenda = list.length
        ? list.map(task => mobileTaskCard(task, now)).join("")
        : `<p class="cal-mobile-empty">Nenhuma tarefa para este dia.</p>`;

    calBody.innerHTML = `
        <section class="cal-mobile-agenda cal-mobile-day-agenda">
            <div class="cal-mobile-agenda-head">
                <div>
                    <span>Agenda</span>
                    <h3>${day.toLocaleDateString(calendarLocale(), { weekday: "long", day: "numeric", month: "long" })}</h3>
                </div>
                <strong>${list.length}</strong>
            </div>
            <div class="cal-mobile-task-list">${agenda}</div>
        </section>`;
}

function render() {
    const now = new Date();
    renderStats(now);
    if (view === "month") renderMonth(now);
    else if (view === "week") { const s = weekStart(current); renderTimeGrid(Array.from({ length: 7 }, (_, i) => addDays(s, i)), now); }
    else renderTimeGrid([current], now);
    document.querySelectorAll(".cal-view-btn").forEach(b => b.classList.toggle("active", b.dataset.view === view));
    if (window.lucide) lucide.createIcons();
}

// ---------- modal ----------
let modalDay = null;
function openDay(dateStr) {
    modalDay = dateStr;
    const list = tasksOf(dateStr), c = counts(list, new Date());
    const d = parse(dateStr);
    calModalContent.innerHTML = `
        <div class="cal-modal-head">
            <div><h3>${d.toLocaleDateString(calendarLocale(), { weekday: "long", day: "numeric", month: "long" })}</h3>
            <p>${c.done} concluída(s) · ${c.pend} pendente(s) · ${c.overdue} atrasada(s)</p></div>
            <button type="button" class="cal-close" data-close aria-label="Fechar">✕</button>
        </div>
        ${list.length ? list.map(t => `
            <div class="cal-item ${t.completed ? "done" : ""}" id="item-${t.id}">
                <span class="cal-dot ${prioClass(t.priority)}"></span>
                <div class="info"><strong>${esc(t.title)}</strong>
                <small>${esc(t.time || "--:--")} · ${esc(t.category)} · Prioridade ${prioText(prioClass(t.priority))}</small></div>
                <button type="button" class="cal-check ${t.completed ? "undo" : ""}" data-toggle="${t.id}" data-date="${t.date}">${t.completed ? "Reabrir" : "Concluir"}</button>
            </div>`).join("") : `<p class="cal-empty">Nenhuma tarefa neste dia.</p>`}
        <a class="cal-go" href="tasks.html">Gerenciar em Tarefas →</a>`;
    calModal.classList.add("show");
}
function closeModal() { calModal.classList.remove("show"); modalDay = null; }

// ---------- eventos ----------
document.getElementById("calViews").addEventListener("click", e => {
    const b = e.target.closest("[data-view]"); if (!b) return;
    view = b.dataset.view; render();
});
function shift(dir) {
    mobileSelectedDate = null;
    if (view === "month") current = new Date(current.getFullYear(), current.getMonth() + dir, 1);
    else current = addDays(current, dir * (view === "week" ? 7 : 1));
    render();
}
document.getElementById("calPrev").onclick = () => shift(-1);
document.getElementById("calNext").onclick = () => shift(1);
document.getElementById("calToday").onclick = () => {
    current = new Date();
    current.setHours(0, 0, 0, 0);
    mobileSelectedDate = null;
    render();
};

calBody.addEventListener("click", e => {
    const selectedDay = e.target.closest("[data-select-day]");
    if (selectedDay) {
        mobileSelectedDate = selectedDay.dataset.selectDay;
        render();
        return;
    }
    const t = e.target.closest("[data-open]");
    if (t) { openDay(t.dataset.date); return; }
    const d = e.target.closest("[data-day]");
    if (d) openDay(d.dataset.day);
});
calModal.addEventListener("click", e => {
    if (e.target === calModal || e.target.closest("[data-close]")) return closeModal();
    const tg = e.target.closest("[data-toggle]");
    if (tg) { toggleTask(tg.dataset.toggle, tg.dataset.date); openDay(modalDay); }
});
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });
window.addEventListener("storage", () => { tasks = obterTarefasUsuario(); render(); });

const calendarMedia = window.matchMedia("(max-width: 767px)");
if (calendarMedia.addEventListener) {
    calendarMedia.addEventListener("change", render);
} else {
    calendarMedia.addListener(render);
}

render();