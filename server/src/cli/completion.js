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

// The candidate lists are data: they are read line by line and matched as literal prefixes, never passed through
// compgen -W or eval (which would expand $(…), backticks and globs in them), and each reply is printf %q-quoted so the
// line the user runs holds the name as typed. Plain bash 3.2 (macOS) has no mapfile, hence the read loop.
const BASH = `# bash completion for trellis. Install: eval "$(trellis completion bash)" in ~/.bashrc
_trellis_reply() {
  local w q
  while IFS= read -r w; do
    [[ -n "$w" && "$w" == "$2"* ]] || continue
    printf -v q '%q' "$w"; COMPREPLY+=("$1$q")
  done
}
_trellis_complete() {
  local line="\${COMP_LINE:0:COMP_POINT}" cur pre=""
  cur="\${line##*[[:space:]]}"
  COMPREPLY=()
  case "$cur" in
    project:*|pro:*|proj:*)
      [[ "$COMP_WORDBREAKS" == *:* ]] || pre="\${cur%%:*}:"
      _trellis_reply "$pre" "\${cur#*:}" < <(command trellis _projects 2>/dev/null) ;;
    +*) _trellis_reply + "\${cur#+}" < <(command trellis _tags 2>/dev/null) ;;
    -?*) _trellis_reply - "\${cur#-}" < <(command trellis _tags 2>/dev/null) ;;
    *) _trellis_reply "" "$cur" < <(command trellis _commands 2>/dev/null) ;;
  esac
}
complete -o default -F _trellis_complete trellis
`;

const ZSH = `#compdef trellis
# zsh completion for trellis. Install: source <(trellis completion zsh) in ~/.zshrc (after compinit)
_trellis() {
  local cur=\${words[CURRENT]}
  local -a c
  case $cur in
    (project:*|pro:*|proj:*) c=("\${(@f)$(command trellis _projects 2>/dev/null)}"); compadd -P "\${cur%%:*}:" -- "\${(@)c:#}" ;;
    (+*) c=("\${(@f)$(command trellis _tags 2>/dev/null)}"); compadd -P + -- "\${(@)c:#}" ;;
    (-?*) c=("\${(@f)$(command trellis _tags 2>/dev/null)}"); compadd -P - -- "\${(@)c:#}" ;;
    (*) c=("\${(@f)$(command trellis _commands 2>/dev/null)}"); compadd -- "\${(@)c:#}" ;;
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
/** A name offered as a completion: no whitespace, control or format (bidi) characters, at most 200 characters. */
const offerable = n => typeof n === "string" && n.length > 0 && n.length <= 200 && !/[\s\p{Cc}\p{Cf}]/u.test(n);
/** The dotted paths of the live projects, sorted (pathOf(projects, id) → names innermost first, as model.projPath). */
function projectNames(data, pathOf) {
  return [...new Set(Object.values(data.projects || {}).filter(p => p && !p.deletedAt).map(p => pathOf(data.projects, p.id).reverse().join(".")))]
    .filter(offerable).sort((a, b) => a.localeCompare(b));
}
/** The tags on open tasks, sorted. */
function tagNames(data, isOpen) {
  const s = new Set(); for (const t of data.tasks || []) if (isOpen(t)) for (const g of t.tags || []) if (offerable(g)) s.add(g);
  return [...s].sort((a, b) => a.localeCompare(b));
}

module.exports = { script, commands, projectNames, tagNames };
