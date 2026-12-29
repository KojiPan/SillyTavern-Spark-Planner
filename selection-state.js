// Logical controls exist independently of the lazily mounted category rows.
export function choiceControl(dataset, checked = false) {
    let control, selected = checked, disabled = false;
    const attributes = new Map();
    return {
        dataset, sparkActions: {},
        get checked() { return selected; },
        set checked(value) { selected = !!value; if (control) control.checked = selected; },
        get disabled() { return disabled; },
        set disabled(value) { disabled = !!value; if (control) control.disabled = disabled; },
        setAttribute(name, value) { attributes.set(name, value); control?.setAttribute(name, value); },
        mount(input) { control = input; Object.assign(input.dataset, dataset); for (const [name, value] of attributes) input.setAttribute(name, value); input.checked = selected; input.disabled = disabled; },
    };
}

export function selectRoundMaterial(controls, id, selected, single = false) {
    const target = controls.find(control => control.dataset.id === id);
    if (!target || (selected && target.dataset.unavailable === 'true')) return false;
    if (single && selected) for (const control of controls) control.checked = false;
    target.checked = selected;
    return true;
}
