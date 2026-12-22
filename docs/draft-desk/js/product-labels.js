// Small, offline presentation adapter. No changes to prompt text or saved drafts.
(function(root) {
  function select(catalogue, appId) {
    if (!Object.hasOwn(catalogue, appId)) throw Error("Unknown application "+appId);
    const {labels,tools,libraryId} = catalogue[appId];
    function label(key) {
      if (!Object.hasOwn(labels,key)) throw Error("Unknown label "+key);
      return labels[key];
    }
    function bind(doc) {
      for(const node of doc.querySelectorAll("[data-label]"))
        node.textContent=label(node.dataset.label);
    }
    function choices(source) {
      const byCode=new Map(source.map(tool=>[tool.code,tool]));
      return Object.entries(tools).map(([choiceId,t])=>{
        if (!byCode.has(t.code)) throw Error("Missing source tool "+t.code);
        return {...byCode.get(t.code), ...t, choiceId};
      });
    }
    return {appId,libraryId,label,tools,choices,bind};
  }
  if(typeof module==="object" && module.exports) module.exports={select};
  else root.ProductLabels={select};
})(globalThis);
