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
    const w = Object.fromEntries(node.widgets.map(widget => [widget.name, widget]));
    if (!w.stack || node.__mpcStackInstalled) return;
    node.__mpcStackInstalled = true;
    for (const name of ["library", "category", "stack"]) w[name].hidden = true;
    const panel = document.createElement("div");
    Object.assign(panel.style, {display:"flex", flexDirection:"column", gap:"5px", width:"100%", overflowY:"auto"});
    const widget = node.addDOMWidget("Stack controls", "mpc-stack-controls", panel,
        {serialize:false, hideOnZoom:false, getMinHeight:()=>Math.min(700, Math.max(120, panel.scrollHeight))});
    widget.serialize = false;
    let generation = 0, loading = true, inventory = {libraries:[], categories:[], collections:[]}, error = "";
    let sub = "", collection = "";
    const presets = new Map();
    const rows = () => {
        const data = JSON.parse(w.stack.value);
        if (!Array.isArray(data)) throw new Error("Invalid stack");
        return data;
    };
    function write(name, value) {
        const old = w[name].value;
        if (typeof w[name].setValue === "function") w[name].setValue(value, {node});
        else {
            w[name].value = value;
            w[name].callback?.(value);
            node.onWidgetChanged?.(name, value, old, w[name]);
            node.graph?.incrementVersion();
        }
    }
    function save(data) { loading=true; write("stack", JSON.stringify(data)); void refresh(); }
    function element(tag, text, parent) {
        const e = document.createElement(tag);
        if (text) e.textContent = text;
        parent.append(e);
        return e;
    }
    function button(parent, text, action, disabled=false) {
        const b = element("button", text, parent);
        b.type = "button"; b.disabled = disabled;
        b.onclick = event => {event.stopPropagation(); action();};
        return b;
    }
    function select(parent, label, value, options, change) {
        const l = element("label", label, parent);
        const s = element("select", "", l);
        s.setAttribute("aria-label", label);
        s.style.width = "100%";
        const choices = [["", "(select)"], ...options.filter(([id])=>id!=="")];
        if (value && !choices.some(([id])=>id===value)) choices.push([value, "Missing: "+value]);
        for (const [id, name] of choices) {
            const o = element("option", name, s); o.value = id;
        }
        s.value = value;
        s.onchange = () => change(s.value);
        return s;
    }
    const pairs = list => list.map(v=>[v,v]);
    function hierarchy(name, value) {
        if (value === w[name].value) return;
        if (rows().length && !window.confirm("Clear the configured stack?")) {render(); return;}
        write("stack", "[]"); write(name,value);
        if (name==="library") write("category","");
        sub=""; collection=""; inventory.collections=[]; presets.clear(); render(); void refresh();
    }
    function render() {
        panel.replaceChildren();
        widget.hidden = !w.enabled.value;
        w.embellishment.hidden = !w.enabled.value;
        if (!w.enabled.value) {node.setDirtyCanvas(true,true); return;}
        let data;
        try {data=rows();} catch(e) {element("div",e.message,panel); button(panel,"Reset invalid stack",()=>{if(window.confirm("Clear invalid stack?"))save([]);});return;}
        select(panel,"Library",w.library.value,pairs(inventory.libraries),v=>hierarchy("library",v));
        select(panel,"Category",w.category.value,pairs(inventory.categories),v=>hierarchy("category",v));
        data.forEach((row,i)=>{
            const group=element("fieldset","",panel);
            element("legend",row.subcategory+" / "+row.collection,group);
            const controls=element("div","",group);
            button(controls,"↑",()=>{[data[i-1],data[i]]=[data[i],data[i-1]];save(data);},i===0);
            button(controls,"↓",()=>{[data[i+1],data[i]]=[data[i],data[i+1]];save(data);},i===data.length-1);
            button(controls,"Remove",()=>{data.splice(i,1);save(data);});
            const formats=inventory.collections.find(c=>identity(c)===identity(row))?.formats??{};
            select(group,"Mode",row.mode,pairs(["off",...["wildcard","preset"].filter(m=>formats[m])]),v=>{if(v){row.mode=v;save(data);}else render();});
            if(row.mode==="preset") {
                const info=presets.get(identity(row));
                select(group,"Preset",row.preset_id,(info?.presets??[]).map(p=>[p.id,p.name]),v=>{row.preset_id=v;save(data);});
                if(info?.error) element("div",info.error,group);
            }
            if(row.mode!=="off"&&!formats[row.mode]) element("div","Missing active collection format",group);
        });
        const canonical = new Map([...(inventory.identities??[]), ...inventory.collections].map(c=>[identity(c), JSON.stringify(c.identity)]));
        const occupied = new Set(data.map(r=>canonical.get(identity(r))));
        const available=loading || occupied.has(undefined) ? [] : inventory.collections.filter(c=>!occupied.has(canonical.get(identity(c))));
        select(panel,"Add subcategory",sub,pairs([...new Set(available.map(c=>c.subcategory))]),v=>{sub=v;collection="";render();});
        select(panel,"Collection",collection,pairs(available.filter(c=>c.subcategory===sub).map(c=>c.collection)),v=>{collection=v;render();});
        const chosen=available.find(c=>c.subcategory===sub&&c.collection===collection);
        button(panel,"+ Add Subcategory",()=>{if(!chosen)return;data.push({subcategory:sub,collection,mode:chosen.formats.preset?"preset":"wildcard",preset_id:"",offset:allocateOffset(data)});sub="";collection="";save(data);},!chosen||data.length>=100);
        button(panel,"Refresh",()=>void refresh());
        if(error) element("div",error,panel);
        node.setDirtyCanvas(true,true);
        const size=node.computeSize();
        if(size[1]>node.size[1])node.setSize([node.size[0],size[1]]);
    }
    async function refresh() {
        const id=++generation;
        loading=true;
        if(!w.enabled.value){render();return;}
        render();
        try {
            const response=await api.fetchApi("/opalfruit/mpc/stack", {
                method: "POST",
                headers: {"Content-Type": "application/json"},
                body: JSON.stringify({library:w.library.value,category:w.category.value,stack:w.stack.value}),
            });
            if(!response.ok)throw new Error("HTTP "+response.status);
            const next=await response.json();
            if(id!==generation)return;
            inventory=next;error=next.error||"";
            const results=await Promise.all(rows().filter(r=>r.mode==="preset").map(async r=>{
                const file=next.collections.find(c=>identity(c)===identity(r))?.formats.preset;
                if(!file)return [identity(r),{presets:[],error:"Missing preset collection"}];
                const q=new URLSearchParams({mode:"preset",library:w.library.value,category:w.category.value,subcategory:r.subcategory,collection:file});
                const res=await api.fetchApi("/opalfruit/mpc/discover?"+q);
                if(!res.ok)throw new Error("HTTP "+res.status);
                return [identity(r),await res.json()];
            }));
            if(id!==generation)return;
            presets.clear();for(const [key,value] of results)presets.set(key,value);
        }catch(e){if(id!==generation)return;error=e.message;}
        loading=Boolean(error);
        render();
    }
    const old=w.enabled.callback;
    w.enabled.callback=function(...args){const result=old?.apply(this,args);void refresh();return result;};
    const configure=node.onConfigure;
    node.onConfigure=function(...args){try{return configure?.apply(this,args);}finally{void refresh();}};
    queueMicrotask(()=>void refresh());
}
app.registerExtension({name:"OpalFruit.MPCStackBuilder",beforeRegisterNodeDef(type,data){
    if(data.name!=="OpalFruitMPCStackBuilder")return;
    const old=type.prototype.onNodeCreated;
    type.prototype.onNodeCreated=function(...args){const result=old?.apply(this,args);install(this);return result;};
}});
