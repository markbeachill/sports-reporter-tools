(function(root) {
  "use strict";
  function scope(source, opts) {
    let text = source;
    if (opts.refs) text = text.split(/^[ \t#*]*(?:bibliography|references|works cited)[*: \t]*$/im)[0];
    if (opts.first) {
      const first=text.search(/\S/);
      if(first>=0) {
        const body=text.slice(first);
        const gap=body.search(/\n[ \t]*\n/);
        const end=gap>=0?gap:body.indexOf("\n");
        text=end<0?"":" ".repeat(first+end)+body.slice(end);
      }
    }
    if (opts.headings) text = text.replace(/^[ \t]*#{1,6}[ \t]+.*$/gm,m=>" ".repeat(m.length));
    const offset = text.length-text.trimStart().length;
    return {text:text.trim(),offset};
  }

  function sections(sentences,text,limit=600) {
    const groups=[];
    let count=0, prev;
    for(const s of sentences) {
      const words=s.text.split(/\s+/).length;
      if(!prev || count+words>limit || (count>=limit*.7 && text.slice(prev.end,s.start).includes("\n"))) {
        groups.push([]);
        count=0;
      }
      groups.at(-1).push(s.n);
      count+=words;
      prev=s;
    }
    return groups;
  }

  function input(sentences,ids) {
    const context = n=>sentences[n-1] ? "Context only (do not review): "+sentences[n-1].text : "";
    return [context(ids[0]-1),...ids.map(n=>"[S"+n+"] "+sentences[n-1].text),context(ids.at(-1)+1)].filter(Boolean).join("\n");
  }
  // The direct WT4-S reply format (JSON Lines) is part of the generated direct prompt:
  // src/prompt-library/app-variants/wt4-sentence-review.md, direct delivery block.
  function record(line,sentences,allowed) {
    let r;
    try {r=JSON.parse(line);} catch {return null;}
    if(!Number.isInteger(r?.n)||!allowed.has(r.n)||!Array.isArray(r.mistakes)) return null;
    const mistakes=[];
    for(const m of r.mistakes) {
      const obj={};
      for(const k of ["words","type","correction","explanation","note"]) {
        const v=m?.[k] ?? "";
        if(typeof v!=="string" || /[\r\n]/.test(v) || (k!=="note"&&!v.trim())) return null;
        obj[k]=v.trim();
      }
      if(!sentences[r.n-1].text.includes(obj.words)) return null;
      mistakes.push(obj);
    }
    return {n:r.n,mistakes};
  }
  const STYLE_TYPES=new Set(["style preference","wordy or inflated"]);
  function style(type) {return STYLE_TYPES.has(String(type).toLowerCase())?1:0;}
  function report(step,markers) {
    const rows=Object.values(step.job.records), counts=new Map();
    const lines=[markers.review_start,"Tool: WT4-S","First focus: "+(rows.length===step.sentences.length?"":"PARTIAL review. ")+rows.length+" of "+step.sentences.length+" sentences checked."];
    for(const r of rows) {
      if(!r.mistakes.length) continue;
      lines.push("S"+r.n,"Sentence: "+step.sentences[r.n-1].text);
      for(const m of r.mistakes) {
        lines.push("Words: "+m.words,"Type: "+m.type,"Correction: "+m.correction,"Explanation: "+m.explanation,"Grammar note: "+m.note);
        counts.set(m.type,(counts.get(m.type)||0)+1);
      }
    }
    // Style choices (WT4's "Style habits are not mistakes") come after the mistakes, and a
    // wordy or inflated habit found in two or more sentences is named once, with WT6.
    const wordy=counts.get("wordy or inflated")||0;
    if(wordy>=2) lines[2]+=" Wordy or inflated wording runs through "+wordy+" sentences: this is one style habit, not a list of mistakes. WT6 Style and Clarity Review is the tool for working on it.";
    if(!counts.size) lines.push("No mistakes found.");
    else lines.push("Patterns:",...Array.from(counts).sort((x,y)=>style(x[0])-style(y[0])||y[1]-x[1]).map(([type,n])=>"- "+type+": "+n));
    return lines.concat(markers.review_end).join("\n");
  }
  root.DraftDeskReview={scope,sections,input,record,report};
})(typeof window==="undefined"?module.exports:window);
