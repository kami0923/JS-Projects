document.addEventListener("DOMContentLoaded", () => {
    const STORAGE_KEY = "seven-lamps-cart";
    const MAX_QUANTITY = 99;

    const $ = id => document.getElementById(id);
    const productList = $("product-list");
    const cartItems = $("cart-items");
    const emptyCartMessage = $("empty-cart");
    const cartTotalMessage = $("cart-total");
    const totalPriceDisplay = $("total-price");
    const checkOutBtn = $("checkout-btn");
    const clearBtn = $("clear-btn");
    const toast = $("toast");

    // The cart is a list of { id, quantity }, in the order things were added.
    let cart = loadCart();

    // ---------- Money ----------
    // Totals are added up in whole cents so that they never drift.
    const cents = price => Math.round(price * 100);
    const money = amount => (amount / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
    const findProduct = id => products.find(p => p.id === id);
    const quantityOf = id => cart.find(line => line.id === id)?.quantity ?? 0;
    const countItems = () => cart.reduce((sum, line) => sum + line.quantity, 0);
    const totalOf = lines => lines.reduce((sum, line) => sum + cents(findProduct(line.id).price) * line.quantity, 0);
    const plural = n => `${n} ${n === 1 ? "lamp" : "lamps"}`;

    // ---------- Storage ----------
    function loadCart() {
        try {
            const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
            if (!Array.isArray(saved)) return [];
            const seen = new Set();
            return saved
                .filter(line => {
                    const valid = products.some(p => p.id === line?.id) && Number.isInteger(line.quantity) && line.quantity > 0 && !seen.has(line.id);
                    if (valid) seen.add(line.id);
                    return valid;
                })
                .map(line => ({ id: line.id, quantity: Math.min(line.quantity, MAX_QUANTITY) }));
        } catch {
            return [];
        }
    }

    function saveCart() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
        } catch {
            // Private browsing can block storage. The cart still works for this visit.
        }
    }

    // ---------- Changing the cart ----------
    function setQuantity(id, quantity) {
        const product = findProduct(id);
        const next = Math.max(0, Math.min(MAX_QUANTITY, quantity));
        const line = cart.find(l => l.id === id);

        if (next === 0) {
            if (!line) return;
            const before = copyCart();
            cart = cart.filter(l => l.id !== id);
            update();
            showUndo(`${product.name} removed`, before);
            return;
        }
        if (line) line.quantity = next;
        else cart.push({ id, quantity: next });
        update({ added: line ? null : id });
        hideToast();
        announce(`${product.name}, quantity ${next}. Cart total ${money(totalOf(cart))}.`);
    }

    const copyCart = () => cart.map(line => ({ ...line }));

    // ---------- Drawing ----------
    function stepper(product, where) {
        return `
            <div class="stepper" role="group" aria-label="${product.name} quantity">
                <button type="button" data-action="less" data-id="${product.id}" data-focus="${where}-less-${product.id}"><span aria-hidden="true">&minus;</span></button>
                <output class="quantity"></output>
                <button type="button" data-action="more" data-id="${product.id}" data-focus="${where}-more-${product.id}" aria-label="One more ${product.name}"><span aria-hidden="true">+</span></button>
            </div>`;
    }

    function fillStepper(root, product, quantity) {
        root.querySelector(".quantity").textContent = quantity;
        root.querySelector("[data-action=more]").disabled = quantity >= MAX_QUANTITY;
        root.querySelector("[data-action=less]").setAttribute("aria-label",
            quantity === 1 ? `Remove ${product.name}` : `One less ${product.name}`);
    }

    products.forEach(product => {
        const pane = document.createElement("li");
        pane.className = `pane${product.wide ? " wide" : ""}`;
        pane.dataset.product = product.id;
        pane.innerHTML = `
            ${drawLamp(product)}
            <div class="pane-info">
                <h2>${product.name}</h2>
                <p class="price">${money(cents(product.price))}</p>
                <p class="note">${product.note}</p>
            </div>
            <div class="pane-action">
                <button type="button" class="primary" data-action="add" data-id="${product.id}" aria-label="Add ${product.name} to cart">Add to cart</button>
                ${stepper(product, "pane")}
            </div>`;
        productList.appendChild(pane);
    });

    function renderWindow() {
        products.forEach(product => {
            const pane = productList.querySelector(`[data-product="${product.id}"]`);
            const quantity = quantityOf(product.id);
            pane.classList.toggle("on", quantity > 0);
            pane.querySelector("[data-action=add]").hidden = quantity > 0;
            pane.querySelector(".stepper").hidden = quantity === 0;
            fillStepper(pane, product, quantity);
        });
    }

    function renderCart(added) {
        cartItems.innerHTML = "";
        cart.forEach(line => {
            const product = findProduct(line.id);
            const item = document.createElement("li");
            item.className = `cart-item on${line.id === added ? " new" : ""}`;
            item.innerHTML = `
                <span class="thumb-frame">${drawThumb(product)}</span>
                <div class="item-name">
                    <h3>${product.name}</h3>
                    <p>${money(cents(product.price))} each</p>
                </div>
                <p class="line-total">${money(cents(product.price) * line.quantity)}</p>
                ${stepper(product, "cart")}
                <button type="button" class="text-btn remove-btn" data-action="remove" data-id="${product.id}" aria-label="Remove ${product.name} from cart">Remove</button>`;
            fillStepper(item, product, line.quantity);
            cartItems.appendChild(item);
        });

        const count = countItems();
        const total = money(totalOf(cart));
        const isEmpty = count === 0;
        emptyCartMessage.hidden = !isEmpty;
        cartTotalMessage.hidden = isEmpty;
        clearBtn.hidden = isEmpty;
        totalPriceDisplay.textContent = total;
        $("cart-count").textContent = count;
        $("mobile-bar").hidden = isEmpty;
        $("mobile-bar-count").textContent = plural(count);
        $("mobile-bar-total").textContent = total;
    }

    function update({ added = null, save = true } = {}) {
        // Redrawing replaces the button that was pressed, so put the focus back where it was.
        const active = document.activeElement;
        const key = active?.dataset?.focus;
        const wasInCart = cartItems.contains(active) || active === clearBtn;
        const pane = active?.closest?.(".pane");

        if (save) saveCart();
        renderWindow();
        renderCart(added);

        const same = key && document.querySelector(`[data-focus="${key}"]`);
        if (same && !same.disabled && same.offsetParent) same.focus({ preventScroll: true });
        else if (pane) {
            const next = quantityOf(Number(pane.dataset.product));
            const action = next === 0 ? "add" : next < MAX_QUANTITY ? "more" : "less";
            pane.querySelector(`[data-action=${action}]`).focus({ preventScroll: true });
        }
        else if (wasInCart) $("cart").focus({ preventScroll: true });
    }

    // ---------- Messages ----------
    let toastTimer;
    let undoCart = null;

    const announce = text => { $("announcer").textContent = text; };

    function startToastTimer() {
        clearTimeout(toastTimer);
        toastTimer = setTimeout(hideToast, 7000);
    }

    function showUndo(text, before) {
        undoCart = before;
        $("toast-text").textContent = text;
        toast.hidden = false;
        announce(`${text}. Undo is available.`);
        startToastTimer();
    }

    function hideToast() {
        clearTimeout(toastTimer);
        toast.hidden = true;
        undoCart = null;
    }

    ["pointerenter", "focusin"].forEach(type => toast.addEventListener(type, () => clearTimeout(toastTimer)));
    ["pointerleave", "focusout"].forEach(type => toast.addEventListener(type, () => { if (!toast.hidden) startToastTimer(); }));

    $("toast-undo").addEventListener("click", () => {
        if (!undoCart) return;
        cart = undoCart;
        hideToast();
        update();
        $("cart").focus({ preventScroll: true });
        announce(`Cart restored. ${plural(countItems())}, ${money(totalOf(cart))}.`);
    });

    // ---------- Controls ----------
    function handleAction(e) {
        const button = e.target.closest("button[data-action]");
        if (!button) return;
        const id = Number(button.dataset.id);
        const change = { add: 1, more: 1, less: -1, remove: -Infinity }[button.dataset.action];
        setQuantity(id, quantityOf(id) + change);
    }
    productList.addEventListener("click", handleAction);
    cartItems.addEventListener("click", handleAction);

    clearBtn.addEventListener("click", () => {
        const before = copyCart();
        cart = [];
        update();
        showUndo("Cart emptied", before);
    });

    checkOutBtn.addEventListener("click", () => {
        if (cart.length === 0) return;
        $("receipt-lines").innerHTML = cart.map(line => {
            const product = findProduct(line.id);
            return `<li><span>${line.quantity} &times; ${product.name}</span> <span>${money(cents(product.price) * line.quantity)}</span></li>`;
        }).join("");
        $("receipt-total").textContent = money(totalOf(cart));
        cart = [];
        hideToast();
        update();
        $("receipt").showModal();
    });
    $("receipt").addEventListener("close", () => $("cart").focus({ preventScroll: true }));

    // Keep two open tabs in step.
    window.addEventListener("storage", e => {
        if (e.key !== STORAGE_KEY && e.key !== null) return;
        cart = loadCart();
        hideToast();
        update({ save: false });
    });

    // The bar at the bottom of small screens steps aside once the cart itself is in view.
    new IntersectionObserver(([entry]) => $("mobile-bar").classList.toggle("away", entry.isIntersecting),
        { rootMargin: "0px 0px -120px 0px" }).observe($("cart"));

    update({ save: false });
});
