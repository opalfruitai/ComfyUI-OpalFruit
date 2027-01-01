import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

export function allocateOffset(rows) {
    const used = new Set(rows.map(row => row.offset));
    for (let i = 0; i < 100; i++) if (!used.has(i)) return i;
    throw new Error("Stack is full");
}
export function identity(row) {
    return JSON.stringify([row.subcategory, row.collection]);
}

function install(node) {
    const w = Object.fromEntries((node.widgets ?? []).map(widget => [widget.name, widget]));
    if (!w.stack || node.__mpcStackInstalled) return;
    node.__mpcStackInstalled = true;

    // Persisted backend widgets remain the single source of truth. The visible
    // controls are a compact, theme-aware presentation of those values.
    for (const name of ["enabled", "library", "category", "stack", "embellishment"])
        w[name].hidden = true;

    const panel = document.createElement("div");
    Object.assign(panel.style, {
        display: "flex", flexDirection: "column", gap: "7px", width: "100%",
        boxSizing: "border-box", padding: "2px 1px 4px",
        color: "var(--input-text, var(--fg-color, #ddd))",
        fontFamily: "var(--font-family, sans-serif)", fontSize: "12px",
    });
    const dom = node.addDOMWidget("MPC Stack controls", "mpc-stack-controls", panel, {
        serialize: false, hideOnZoom: false, margin: 2,
        getMinHeight: () => Math.min(760, Math.max(100, panel.scrollHeight + 4)),
    });
    dom.serialize = false;

    let generation = 0, loading = true;
    let inventory = {libraries: [], categories: [], collections: [], identities: []};
    let error = "", addSubcategory = "", addCollection = "";
    const presets = new Map();

    const rows = () => {
        const data = JSON.parse(w.stack.value || "[]");
        if (!Array.isArray(data)) throw new Error("Stack configuration must be a JSON array.");
        return data;
    };
    function write(name, value) {
        const widget = w[name], previous = widget.value;
        if (previous === value) return;
        if (typeof widget.setValue === "function") widget.setValue(value, {node});
        else {
            widget.value = value;
            widget.callback?.(value);
            node.onWidgetChanged?.(name, value, previous, widget);
            node.graph?.incrementVersion?.();
        }
        node.setDirtyCanvas?.(true, true);
    }
    function save(data) {
        write("stack", JSON.stringify(data));
        void refresh();
    }
    function el(tag, parent, text) {
        const item = document.createElement(tag);
        if (text !== undefined) item.textContent = text;
        parent.append(item);
        return item;
    }
    function styleButton(b, {active=false, quiet=false, danger=false}={}) {
        Object.assign(b.style, {
            minWidth: "0", minHeight: "25px", padding: "3px 8px",
            borderRadius: "5px", border: "1px solid var(--border-color, #555)",
            background: active ? "var(--p-button-primary-background, var(--primary-color, #416d93))"
                : "var(--comfy-input-bg, #292929)",
            color: active ? "#fff" : danger ? "var(--error-text, #e58b82)" : "var(--input-text, #ddd)",
            opacity: quiet ? "0.8" : "1", fontSize: "11px", lineHeight: "16px",
            cursor: b.disabled ? "default" : "pointer", flex: "1 1 0",
        });
        b.disabled && (b.style.opacity = "0.35");
    }
    function button(parent, text, action, options={}) {
        const b = el("button", parent, text);
        b.type = "button";
        styleButton(b, options);
        b.disabled = Boolean(options.disabled);
        b.addEventListener("click", event => {
            event.preventDefault(); event.stopPropagation();
            if (!b.disabled) action();
        });
        return b;
    }
    function label(parent, text) {
        const l = el("div", parent, text);
        Object.assign(l.style, {fontSize:"10px", color:"var(--descrip-text, #aaa)", marginBottom:"3px"});
        return l;
    }
    function select(parent, title, value, options, change) {
        const wrap = el("div", parent);
        label(wrap, title);
        const s = el("select", wrap);
        Object.assign(s.style, {
            display:"block", width:"100%", minWidth:"0", height:"27px",
            boxSizing:"border-box", padding:"3px 7px",
            borderRadius:"5px", border:"1px solid var(--border-color, #555)",
            background:"var(--comfy-input-bg, #292929)",
            color:"var(--input-text, #ddd)", fontSize:"11px",
        });
        const choices = [["", "(select)"], ...options.filter(([id]) => id !== "")];
        if (value && !choices.some(([id]) => id === value)) choices.push([value, "⚠ Missing: " + value]);
        for (const [id, name] of choices) {
            const option = el("option", s, name); option.value = id;
        }
        s.value = value;
        s.addEventListener("change", event => {event.stopPropagation(); change(s.value);});
        return s;
    }
    const pairs = values => values.map(value => [value, value]);
    function section(parent, title) {
        const box = el("section", parent);
        Object.assign(box.style, {
            border:"1px solid var(--border-color, #555)", borderRadius:"6px",
            padding:"7px", background:"var(--comfy-menu-bg, rgba(0,0,0,.08))",
            display:"flex", flexDirection:"column", gap:"6px", minWidth:"0",
        });
        if (title) {
            const heading = el("div", box, title);
            Object.assign(heading.style,{fontSize:"11px",fontWeight:"600",color:"var(--input-text, #ddd)"});
        }
        return box;
    }
    function setEnabled(value) { write("enabled", value); render(); }
    function changeHierarchy(name, value) {
        if (value === w[name].value) return;
        let current;
        try { current = rows(); } catch { current = []; }
        if (current.length && !window.confirm("Changing the library or category clears the current stack. Continue?")) {
            render(); return;
        }
        write("stack", "[]");
        write(name, value);
        if (name === "library") write("category", "");
        addSubcategory = ""; addCollection = ""; presets.clear();
        void refresh();
    }
    function render() {
        panel.replaceChildren();
        const enabled = Boolean(w.enabled.value);
        const modeRow = el("div", panel);
        Object.assign(modeRow.style,{display:"flex",gap:"4px",width:"100%"});
        button(modeRow,"Off",()=>setEnabled(false),{active:!enabled});
        button(modeRow,"On",()=>setEnabled(true),{active:enabled});
        if (!enabled) {
            const note = el("div",panel,"Department disabled — stack configuration is retained.");
            note.style.cssText += ";font-size:10px;color:var(--descrip-text, #999);padding:3px";
            node.setDirtyCanvas?.(true,true);
            return;
        }
        const data = rows();
        const hierarchy = section(panel);
        select(hierarchy,"Library",w.library.value,pairs(inventory.libraries),v=>changeHierarchy("library",v));
        select(hierarchy,"Category",w.category.value,pairs(inventory.categories),v=>changeHierarchy("category",v));

        const titleRow = el("div",panel);
        Object.assign(titleRow.style,{display:"flex",alignItems:"center",justifyContent:"space-between",marginTop:"1px"});
        const title = el("div",titleRow,"Stack entries");
        title.style.cssText += ";font-weight:600;font-size:11px";
        const count = el("div",titleRow, data.length + " / 100");
        count.style.cssText += ";font-size:10px;color:var(--descrip-text, #999)";

        data.forEach((row,index)=>{
            const card = section(panel, row.subcategory + " / " + row.collection);
            const head = card.firstChild;
            head.style.display="flex"; head.style.alignItems="center"; head.style.justifyContent="space-between";
            const actions = el("div",head);
            Object.assign(actions.style,{display:"flex",gap:"3px",marginLeft:"6px"});
            button(actions,"↑",()=>{const next=rows();[next[index-1],next[index]]=[next[index],next[index-1]];save(next);},{quiet:true,disabled:index===0});
            button(actions,"↓",()=>{const next=rows();[next[index+1],next[index]]=[next[index],next[index+1]];save(next);},{quiet:true,disabled:index===data.length-1});
            button(actions,"×",()=>{const next=rows();next.splice(index,1);save(next);},{danger:true,quiet:true});
            const canonical = inventory.collections.find(c=>identity(c)===identity(row));
            const formats = canonical?.formats ?? {};
            const modeRow = el("div",card);
            Object.assign(modeRow.style,{display:"flex",gap:"4px"});
            for (const mode of ["off","wildcard","preset"]) {
                const available = mode==="off" || Boolean(formats[mode]);
                button(modeRow,mode[0].toUpperCase()+mode.slice(1),()=>{
                    const next=rows();next[index].mode=mode;save(next);
                },{active:row.mode===mode,disabled:!available});
            }
            if (row.mode==="preset") {
                const info=presets.get(identity(row));
                select(card,"Preset",row.preset_id,(info?.presets??[]).map(p=>[p.id,p.name]),value=>{
                    const next=rows();next[index].preset_id=value;write("stack",JSON.stringify(next));render();
                });
                if(info?.error) {
                    const warning=el("div",card,info.error);
                    warning.style.cssText += ";font-size:10px;color:var(--error-text, #d88)";
                }
            }
            if(row.mode!=="off"&&!formats[row.mode]) {
                const warning=el("div",card,"Selected collection format is missing.");
                warning.style.cssText += ";font-size:10px;color:var(--error-text, #d88)";
            }
            const offset=el("div",card,"Seed offset " + row.offset);
            offset.style.cssText += ";font-size:9px;color:var(--descrip-text, #999);text-align:right";
        });

        const canonicalMap=new Map([...(inventory.identities??[]),...inventory.collections]
            .map(c=>[identity(c),JSON.stringify(c.identity)]));
        const occupied=new Set(data.map(row=>canonicalMap.get(identity(row))));
        const available=loading||occupied.has(undefined)?[]:inventory.collections.filter(c=>!occupied.has(canonicalMap.get(identity(c))));
        const add=section(panel,"Add subcategory");
        select(add,"Subcategory",addSubcategory,pairs([...new Set(available.map(c=>c.subcategory))]),value=>{
            addSubcategory=value;
            const matches=available.filter(c=>c.subcategory===value);
            addCollection=matches.length===1?matches[0].collection:"";
            render();
        });
        select(add,"Collection",addCollection,pairs(available.filter(c=>c.subcategory===addSubcategory).map(c=>c.collection)),value=>{
            addCollection=value;render();
        });
        const chosen=available.find(c=>c.subcategory===addSubcategory&&c.collection===addCollection);
        button(add,"+ Add to stack",()=>{
            if(!chosen)return;
            const next=rows();
            next.push({subcategory:addSubcategory,collection:addCollection,
                mode:chosen.formats.preset?"preset":"wildcard",preset_id:"",offset:allocateOffset(next)});
            addSubcategory="";addCollection="";save(next);
        },{active:false,disabled:!chosen||data.length>=100});

        const embellishment=section(panel,"Embellishment");
        const textarea=el("textarea",embellishment);
        textarea.value=w.embellishment.value??"";
        textarea.placeholder="Additional creative direction…";
        textarea.rows=3;
        Object.assign(textarea.style,{
            width:"100%",minHeight:"58px",boxSizing:"border-box",resize:"vertical",
            padding:"6px 7px",borderRadius:"5px",border:"1px solid var(--border-color, #555)",
            background:"var(--comfy-input-bg, #292929)",color:"var(--input-text, #ddd)",
            fontSize:"11px",fontFamily:"inherit",
        });
        textarea.addEventListener("input",()=>{
            w.embellishment.value=textarea.value;
            w.embellishment.callback?.(textarea.value);
            node.onWidgetChanged?.("embellishment",textarea.value,undefined,w.embellishment);
            node.graph?.incrementVersion?.();
        });
        const footer=el("div",panel);
        Object.assign(footer.style,{display:"flex",alignItems:"center",gap:"6px"});
        button(footer,"↻ Refresh library",()=>void refresh(),{quiet:true});
        if(error) {
            const message=el("div",panel,error);
            message.style.cssText += ";font-size:10px;color:var(--error-text, #d88)";
        }
        node.setDirtyCanvas?.(true,true);
        const size=node.computeSize();
        node.setSize?.([node.size[0],Math.max(size[1],panel.scrollHeight+54)]);
    }

    async function refresh() {
        const id=++generation;
        loading=true;
        if(!w.enabled.value){render();return;}
        render();
        try {
            const response=await api.fetchApi("/opalfruit/mpc/stack",{
                method:"POST",headers:{"Content-Type":"application/json"},
                body:JSON.stringify({library:w.library.value,category:w.category.value,stack:w.stack.value}),
            });
            if(!response.ok)throw new Error("HTTP "+response.status);
            const next=await response.json();
            if(id!==generation)return;
            inventory=next;error=next.error||"";
            const results=await Promise.all(rows().filter(row=>row.mode==="preset").map(async row=>{
                const file=next.collections.find(c=>identity(c)===identity(row))?.formats.preset;
                if(!file)return [identity(row),{presets:[],error:"Missing preset collection"}];
                const query=new URLSearchParams({mode:"preset",library:w.library.value,category:w.category.value,
                    subcategory:row.subcategory,collection:file});
                const res=await api.fetchApi("/opalfruit/mpc/discover?"+query);
                if(!res.ok)throw new Error("HTTP "+res.status);
                return [identity(row),await res.json()];
            }));
            if(id!==generation)return;
            presets.clear();for(const [key,value] of results)presets.set(key,value);
        }catch(e){if(id!==generation)return;error=e.message;}
        loading=Boolean(error);
        render();
    }
    const enabledCallback=w.enabled.callback;
    w.enabled.callback=function(...args){const result=enabledCallback?.apply(this,args);void refresh();return result;};
    const configure=node.onConfigure;
    node.onConfigure=function(...args){try{return configure?.apply(this,args);}finally{void refresh();}};
    queueMicrotask(()=>void refresh());
}
app.registerExtension({name:"OpalFruit.MPCStackBuilder",beforeRegisterNodeDef(type,data){
    if(data.name!=="OpalFruitMPCStackBuilder")return;
    const old=type.prototype.onNodeCreated;
    type.prototype.onNodeCreated=function(...args){const result=old?.apply(this,args);install(this);return result;};
}});
