document.addEventListener("DOMContentLoaded", () => {
    // Same key and same id, text and completed fields as the first version,
    // so lists that were saved before the redesign still open.
    const STORAGE_KEY = "tasks";
    const BACKUP_KEY = "tasks-unreadable-backup";

    const $ = id => document.getElementById(id);
    const todoInput = $("todo-input");
    const dueInput = $("due-input");
    const priorityInput = $("priority-input");
    const todoList = $("todo-list");
    const search = $("search");
    const toast = $("toast");

    const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 };
    const PRIORITY_LABEL = { high: "High", medium: "Medium", low: "Low" };

    let tasks = [];
    let filter = "all";
    let editingId = null;
    let shownDay = "";

    // ---------- Dates ----------
    // Due dates are kept as local "YYYY-MM-DD" text, which also sorts correctly.
    function dayKey(offset = 0) {
        const d = new Date();
        d.setDate(d.getDate() + offset);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    }

    function parseDay(key) {
        const [y, m, d] = key.split("-").map(Number);
        return new Date(y, m - 1, d);
    }

    const isDay = value => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(parseDay(value));

    function describeDay(key) {
        if (key === dayKey(-1)) return "Yesterday";
        if (key === dayKey()) return "Today";
        if (key === dayKey(1)) return "Tomorrow";
        const options = { weekday: "short", day: "numeric", month: "short" };
        if (parseDay(key).getFullYear() !== new Date().getFullYear()) options.year = "numeric";
        return parseDay(key).toLocaleDateString("en-GB", options);
    }

    // ---------- Storage ----------
    function readSaved() {
        let raw = null;
        try {
            raw = localStorage.getItem(STORAGE_KEY);
            const saved = JSON.parse(raw) ?? [];
            if (Array.isArray(saved)) return saved;
        } catch { /* blocked storage or broken JSON, handled below */ }
        // Keep a copy of anything unreadable instead of overwriting it.
        try { if (raw) localStorage.setItem(BACKUP_KEY, raw); } catch { /* storage is blocked */ }
        return [];
    }

    function loadTasks() {
        const ids = new Set();
        return readSaved().filter(t => typeof t?.text === "string").map(t => {
            let id = Number.isFinite(t.id) ? t.id : Date.now();
            while (ids.has(id)) id++;
            ids.add(id);
            return {
                ...t,
                id,
                completed: Boolean(t.completed),
                due: isDay(t.due) ? t.due : "",
                priority: Object.hasOwn(PRIORITY_ORDER, t.priority) ? t.priority : "",
            };
        });
    }

    function saveTasks() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
            $("notice").hidden = true;
        } catch {
            $("notice").textContent = "This browser is not letting the list be saved. Your tasks will be lost when you close this tab.";
            $("notice").hidden = false;
        }
    }

    // ---------- Changing tasks ----------
    function nextId() {
        return Math.max(Date.now(), ...tasks.map(t => t.id + 1));
    }

    function addTask(text, due, priority) {
        const task = { id: nextId(), text, completed: false, due, priority };
        tasks.push(task);
        // Show the new task even when the current view would hide it.
        if (filter === "completed") filter = "all";
        search.value = "";
        saveTasks();
        render(task.id);
        announce(`Added ${text}`);
        todoList.querySelector(`[data-id="${task.id}"]`)?.scrollIntoView({ block: "nearest" });
    }

    function toggleTask(id) {
        const task = tasks.find(t => t.id === id);
        if (!task) return;
        task.completed = !task.completed;
        saveTasks();
        render();
        announce(`${task.text} marked as ${task.completed ? "done" : "not done"}`);
    }

    function removeTasks(shouldRemove, message) {
        const before = tasks;
        tasks = tasks.filter(t => !shouldRemove(t));
        saveTasks();
        render();
        showUndo(message, before.filter(shouldRemove));
    }

    // ---------- Grouping ----------
    function groupTasks(list) {
        const today = dayKey();
        const groups = [
            { name: "Overdue", test: t => t.due && t.due < today },
            { name: "Today", test: t => t.due === today },
            { name: "Upcoming", test: t => t.due > today },
            { name: "No date", test: t => !t.due },
        ];
        const open = list.filter(t => !t.completed);
        const result = groups.map(({ name, test }) => ({
            name,
            tasks: open.filter(test).sort((a, b) =>
                (name === "Today" || name === "No date" ? 0 : a.due.localeCompare(b.due))
                || (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3)
                || a.id - b.id),
        }));
        result.push({ name: "Done", tasks: list.filter(t => t.completed) });
        return result.filter(g => g.tasks.length > 0);
    }

    function visibleTasks() {
        const words = search.value.trim().toLowerCase();
        return tasks.filter(t =>
            (filter === "all" || t.completed === (filter === "completed"))
            && t.text.toLowerCase().includes(words));
    }

    // ---------- Drawing ----------
    // Task text only ever goes in through textContent or value, never as HTML.
    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function actionButton(label, action, task) {
        const button = el("button", "row-btn", label);
        button.type = "button";
        button.dataset.action = action;
        button.dataset.focus = `${action}-${task.id}`;
        button.setAttribute("aria-label", `${label} ${task.text}`);
        return button;
    }

    function renderTask(task, groupName) {
        const li = el("li", `task${task.completed ? " completed" : ""}`);
        li.dataset.id = task.id;
        if (task.priority) li.dataset.priority = task.priority;

        if (task.id === editingId) {
            li.classList.add("editing");
            li.appendChild(renderEditor(task));
            return li;
        }

        const label = el("label", "task-main");
        const box = el("input");
        box.type = "checkbox";
        box.checked = task.completed;
        box.dataset.focus = `toggle-${task.id}`;
        const body = el("span", "task-body");
        body.appendChild(el("span", "task-text", task.text));

        const meta = el("span", "task-meta");
        if (task.priority) meta.appendChild(el("span", `priority ${task.priority}`, `${PRIORITY_LABEL[task.priority]} priority`));
        if (task.due && groupName !== "Today") meta.appendChild(el("span", groupName === "Overdue" ? "late" : "", `Due ${describeDay(task.due).replace(/^(Yesterday|Today|Tomorrow)$/, w => w.toLowerCase())}`));
        if (meta.childNodes.length) body.appendChild(meta);

        label.append(box, body);
        const actions = el("div", "task-actions");
        actions.append(actionButton("Edit", "edit", task), actionButton("Delete", "delete", task));
        li.append(label, actions);
        return li;
    }

    function renderEditor(task) {
        const form = el("form", "editor");
        const text = el("input");
        text.type = "text";
        text.name = "text";
        text.maxLength = 300;
        text.value = task.text;
        text.setAttribute("aria-label", "Task");

        const due = dueInput.closest("label").cloneNode(true);
        const dueField = due.querySelector("input");
        dueField.removeAttribute("id");
        dueField.name = "due";
        dueField.value = task.due;

        const priority = priorityInput.closest("label").cloneNode(true);
        const priorityField = priority.querySelector("select");
        priorityField.removeAttribute("id");
        priorityField.name = "priority";
        priorityField.value = task.priority;

        const save = el("button", "primary", "Save");
        const cancel = el("button", "row-btn", "Cancel");
        cancel.type = "button";
        cancel.dataset.action = "cancel";
        const options = el("div", "add-options");
        const buttons = el("div", "editor-buttons");
        buttons.append(cancel, save);
        options.append(due, priority, buttons);
        form.append(text, options);
        return form;
    }

    function render(newId) {
        const focusKey = document.activeElement?.dataset?.focus;
        const listHadFocus = todoList.contains(document.activeElement);

        renderDay();
        const list = visibleTasks();
        todoList.textContent = "";

        groupTasks(list).forEach(group => {
            const section = el("section", `group${group.name === "Overdue" ? " overdue" : ""}`);
            const head = el("div", "group-head");
            const title = el("h2", "", group.name);
            title.appendChild(el("span", "count", group.tasks.length));
            head.appendChild(title);
            if (group.name === "Done") {
                const clear = el("button", "row-btn", "Clear done");
                clear.type = "button";
                clear.dataset.action = "clear";
                head.appendChild(clear);
            }
            const ul = el("ul");
            group.tasks.forEach(task => {
                const li = renderTask(task, group.name);
                if (task.id === newId) li.classList.add("new");
                ul.appendChild(li);
            });
            section.append(head, ul);
            todoList.appendChild(section);
        });

        const done = tasks.filter(t => t.completed).length;
        const counts = { all: tasks.length, active: tasks.length - done, completed: done };
        document.querySelectorAll("[data-filter]").forEach(button => {
            button.setAttribute("aria-pressed", button.dataset.filter === filter);
            button.querySelector("span").textContent = counts[button.dataset.filter];
        });
        $("toolbar").hidden = tasks.length === 0;
        renderEmpty(list.length);

        // Redrawing replaces the control that was used, so give the focus back.
        const same = focusKey && todoList.querySelector(`[data-focus="${focusKey}"]`);
        if (same) same.focus({ preventScroll: true });
        else if (listHadFocus && editingId === null) (todoList.querySelector("input[type=checkbox]") ?? todoInput).focus({ preventScroll: true });
    }

    function renderEmpty(shown) {
        $("empty").hidden = shown > 0;
        if (shown > 0) return;
        let title = "Nothing on the list yet.";
        let text = "Add your first task above. A due date and a priority are optional.";
        if (tasks.length && search.value.trim()) {
            title = `No tasks match “${search.value.trim()}”.`;
            text = filter === "all" ? "Try a shorter word." : "Try a shorter word, or look in All.";
        } else if (tasks.length && filter === "active") {
            title = "Everything is done.";
            text = "Finished tasks are under Done.";
        } else if (tasks.length) {
            title = "Nothing finished yet.";
            text = "Tick a task and it will appear here.";
        }
        $("empty").querySelector(".empty-title").textContent = title;
        $("empty").querySelector(".empty-text").textContent = text;
    }

    // The large date fills with colour as tasks are finished.
    function renderDay() {
        const now = new Date();
        shownDay = dayKey();
        $("weekday").textContent = now.toLocaleDateString("en-GB", { weekday: "long" });
        $("numeral").textContent = now.getDate();
        $("month").innerHTML = "";
        $("month").append(el("span", "sr-only", `${now.getDate()} `), now.toLocaleDateString("en-GB", { month: "long", year: "numeric" }));

        const done = tasks.filter(t => t.completed).length;
        $("numeral").style.setProperty("--done", tasks.length ? done / tasks.length : 0);
        $("progress").textContent = tasks.length ? `${done} of ${tasks.length} done` : "No tasks yet";
    }

    // ---------- Messages ----------
    let toastTimer;
    let removed = [];

    const announce = text => { $("announcer").textContent = text; };

    function startToastTimer() {
        clearTimeout(toastTimer);
        toastTimer = setTimeout(hideToast, 7000);
    }

    function showUndo(text, list) {
        removed = list;
        $("toast-text").textContent = text;
        toast.hidden = false;
        announce(`${text}. Undo is available.`);
        startToastTimer();
    }

    function hideToast() {
        clearTimeout(toastTimer);
        toast.hidden = true;
        removed = [];
    }

    ["pointerenter", "focusin"].forEach(type => toast.addEventListener(type, () => clearTimeout(toastTimer)));
    ["pointerleave", "focusout"].forEach(type => toast.addEventListener(type, () => { if (!toast.hidden) startToastTimer(); }));

    $("toast-undo").addEventListener("click", () => {
        const back = removed.filter(r => !tasks.some(t => t.id === r.id));
        tasks = [...tasks, ...back].sort((a, b) => a.id - b.id);
        hideToast();
        saveTasks();
        render();
        const first = back[0] && todoList.querySelector(`[data-focus="toggle-${back[0].id}"]`);
        (first ?? todoInput).focus();
        announce(back.length === 1 ? `${back[0].text} restored` : `${back.length} tasks restored`);
    });

    // ---------- Adding ----------
    const chips = document.querySelectorAll("[data-due]");
    const chipDay = chip => dayKey(chip.dataset.due === "tomorrow" ? 1 : 0);
    const syncChips = () => chips.forEach(c => c.setAttribute("aria-pressed", dueInput.value === chipDay(c)));

    chips.forEach(chip => chip.addEventListener("click", () => {
        dueInput.value = dueInput.value === chipDay(chip) ? "" : chipDay(chip);
        syncChips();
    }));
    dueInput.addEventListener("input", syncChips);

    function showFormError(text) {
        $("form-error").textContent = text;
        todoInput.toggleAttribute("aria-invalid", Boolean(text));
    }

    $("add-form").addEventListener("submit", e => {
        e.preventDefault();
        const text = todoInput.value.trim();
        if (text === "") {
            showFormError("Write the task first.");
            todoInput.focus();
            return;
        }
        addTask(text, dueInput.value, priorityInput.value);
        e.target.reset();
        syncChips();
        showFormError("");
        todoInput.focus({ preventScroll: true });
    });
    todoInput.addEventListener("input", () => showFormError(""));

    // ---------- The list ----------
    todoList.addEventListener("change", e => {
        if (e.target.type === "checkbox") toggleTask(Number(e.target.closest(".task").dataset.id));
    });

    function stopEditing(id) {
        editingId = null;
        render();
        todoList.querySelector(`[data-focus="edit-${id}"]`)?.focus({ preventScroll: true });
    }

    todoList.addEventListener("click", e => {
        const button = e.target.closest("[data-action]");
        if (!button) return;
        const id = Number(button.closest(".task")?.dataset.id);
        const task = tasks.find(t => t.id === id);
        switch (button.dataset.action) {
            case "edit":
                editingId = id;
                render();
                todoList.querySelector(".editor input[name=text]").select();
                break;
            case "cancel":
                stopEditing(id);
                break;
            case "delete":
                removeTasks(t => t.id === id, `Deleted “${task.text}”`);
                break;
            case "clear": {
                // Only what is on screen: a search may be hiding other done tasks.
                const shown = new Set(visibleTasks().filter(t => t.completed).map(t => t.id));
                const count = shown.size;
                removeTasks(t => shown.has(t.id), `Cleared ${count} done ${count === 1 ? "task" : "tasks"}`);
                break;
            }
        }
    });

    todoList.addEventListener("submit", e => {
        e.preventDefault();
        const fields = e.target.elements;
        const text = fields.text.value.trim();
        if (text === "") {
            fields.text.setAttribute("aria-invalid", "true");
            fields.text.placeholder = "A task needs some text";
            fields.text.focus();
            return;
        }
        const id = editingId;
        const task = tasks.find(t => t.id === id);
        if (task) Object.assign(task, { text, due: fields.due.value, priority: fields.priority.value });
        saveTasks();
        stopEditing(id);
        announce(`Saved ${text}`);
    });

    todoList.addEventListener("keydown", e => {
        if (e.key === "Escape" && editingId !== null) stopEditing(editingId);
    });

    // ---------- Filters and search ----------
    document.querySelectorAll("[data-filter]").forEach(button => button.addEventListener("click", () => {
        filter = button.dataset.filter;
        editingId = null;
        render();
    }));
    search.addEventListener("input", () => { editingId = null; render(); });

    // ---------- Staying up to date ----------
    window.addEventListener("storage", e => {
        if (e.key !== STORAGE_KEY && e.key !== null) return;
        tasks = loadTasks();
        editingId = null;
        hideToast();
        render();
    });

    // Move tasks between Today and Overdue when midnight passes with the page open.
    function checkDay() {
        if (shownDay !== dayKey() && editingId === null) {
            render();
            syncChips();
        }
    }
    setInterval(checkDay, 60000);
    document.addEventListener("visibilitychange", checkDay);

    tasks = loadTasks();
    render();
});
