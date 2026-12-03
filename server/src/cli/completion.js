"use strict";
/**
 * Shell completion for the `trellis` command-line client (FULL-TASKWARRIOR row 228; Taskwarrior's `_commands`,
 * `_projects`, `_tags` helper commands and its bash / zsh / fish completion scripts, by documented behaviour only).
 *
 *   script(shell)            the completion script for bash, zsh or fish (null for another shell); it calls
 *                            `trellis _commands`, `trellis _projects` and `trellis _tags` while the user presses Tab, so
 *                            the lists follow the server's data
 *   commands(all, aliases)   the command words, one per line: every command, the built-in aliases and rc aliases
 *   projectNames(data, path) the dotted paths of the live projects (Home, Home.Garden), sorted
 *   tagNames(data, isOpen)   the tags on open tasks, sorted
 *
 * Install: `eval "$(trellis completion bash)"` in ~/.bashrc, `source <(trellis completion zsh)` in ~/.zshrc,
 * `trellis completion fish > ~/.config/fish/completions/trellis.fish`.
 */

const BASH = `# bash completion for trellis. Install: eval "$(trellis completion bash)" in ~/.bashrc
_trellis_complete() {
  local line="\${COMP_LINE:0:COMP_POINT}" cur pre="" IFS=$'\\n'
  cur="\${line##*[[:space:]]}"
  case "$cur" in
    project:*|pro:*|proj:*)
      [[ "$COMP_WORDBREAKS" == *:* ]] || pre="\${cur%%:*}:"
      COMPREPLY=($(compgen -P "$pre" -W "$(command trellis _projects 2>/dev/null)" -- "\${cur#*:}")) ;;
    +*) COMPREPLY=($(compgen -P "+" -W "$(command trellis _tags 2>/dev/null)" -- "\${cur#+}")) ;;
    -?*) COMPREPLY=($(compgen -P "-" -W "$(command trellis _tags 2>/dev/null)" -- "\${cur#-}")) ;;
    *) COMPREPLY=($(compgen -W "$(command trellis _commands 2>/dev/null)" -- "$cur")) ;;
  esac
}
complete -o default -F _trellis_complete trellis
`;

const ZSH = `#compdef trellis
# zsh completion for trellis. Install: source <(trellis completion zsh) in ~/.zshrc (after compinit)
_trellis() {
  local cur=\${words[CURRENT]}
  case $cur in
    (project:*|pro:*|proj:*) compadd -P "\${cur%%:*}:" -- \${(f)"$(command trellis _projects 2>/dev/null)"} ;;
    (+*) compadd -P + -- \${(f)"$(command trellis _tags 2>/dev/null)"} ;;
    (-?*) compadd -P - -- \${(f)"$(command trellis _tags 2>/dev/null)"} ;;
    (*) compadd -- \${(f)"$(command trellis _commands 2>/dev/null)"} ;;
  esac
}
compdef _trellis trellis
`;

const FISH = `# fish completion for trellis. Install: trellis completion fish > ~/.config/fish/completions/trellis.fish
complete -c trellis -f -a '(command trellis _commands 2>/dev/null)'
complete -c trellis -f -a '(command trellis _tags 2>/dev/null | string replace -r "^" "+")'
complete -c trellis -f -a '(command trellis _projects 2>/dev/null | string replace -r "^" "project:")'
`;

/** The completion script for shell (bash, zsh or fish), or null. */
const script = shell => ({ bash: BASH, zsh: ZSH, fish: FISH })[String(shell || "").toLowerCase()] || null;

/** Every command word (commands, the built-in aliases and rc alias.<name> settings), sorted, without the _helpers. */
function commands(all, aliases, rc = {}) {
  const user = Object.keys(rc).filter(k => /^alias\.[^.\s]+$/.test(k)).map(k => k.slice(6));
  return [...new Set([...all, ...Object.keys(aliases), ...user])].filter(w => !w.startsWith("_") && /^[\w.?-]+$/.test(w)).sort();
}
/** The dotted paths of the live projects, sorted (pathOf(projects, id) → names innermost first, as model.projPath). */
function projectNames(data, pathOf) {
  return [...new Set(Object.values(data.projects || {}).filter(p => p && !p.deletedAt).map(p => pathOf(data.projects, p.id).reverse().join(".")))]
    .filter(n => n && !/[\s\n]/.test(n)).sort((a, b) => a.localeCompare(b));
}
/** The tags on open tasks, sorted. */
function tagNames(data, isOpen) {
  const s = new Set(); for (const t of data.tasks || []) if (isOpen(t)) for (const g of t.tags || []) if (typeof g === "string" && g && !/\s/.test(g)) s.add(g);
  return [...s].sort((a, b) => a.localeCompare(b));
}

module.exports = { script, commands, projectNames, tagNames };
