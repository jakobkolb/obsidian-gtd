/*
 * Set this to be the full path for the note where you want to store your completed tasks
 * Docs: https://github.com/alangrainger/obsidian-gtd/blob/main/00%20Documentation/Task%20menu%20template.md#archiveremove-completed-tasks
*/
const completedTasksNote = '01 Project Management/🗄️ Completed tasks.md'
const somedayTasksNote = '01 Project Management/💤 Someday.md'
const taskLinePattern = /^[ \t]*- \[[ x]\]/

const isLineATask = (line) => line.match(taskLinePattern) !== null

const toggleIndicator = (note, indicator) => {
  if (!note.isEditMode()) {
    // Not in editing mode, so it's uncertain which task we want to affect
    return ''
  }
  const line = note.getCurrentLine()
  if (!isLineATask(line)) {
    return
  }
  const indicatorWithWhitespacePattern = new RegExp(` *${indicator} *`, 'g')

  if (line.match(indicator)) {
    // remove indicator anywhere in the line including adjacent whitespace and trim the end of it
    note.setCurrentLine(line.replaceAll(indicatorWithWhitespacePattern, ' ').trimEnd())
    return
  } else {
    // append indicator to end of line
    note.setCurrentLine(`${line} ${indicator}`)
    return
  }
}

class main {
  constructor() {
    const tp = app.plugins.plugins['templater-obsidian'].templater.current_functions_object
    tp.user._init_template(this)
  }

  async openMenu() {
    const options = [
      {
        label: 'Insert task',
        function: this.insertNewTask
      },
      {
        label: 'Insert waiting on task',
        function: this.insertNewTask,
        params: {
          type: 'waiting-on'
        }
      },
      {
        label: 'Toggle #someday',
        function: this.toggleSomeday
      },
      {
        label: 'Toggle priority 🔼',
        function: this.togglePriority
      },
      {
        label: 'Move #someday tasks',
        function: this.moveSomedayTasks
      },
      {
        label: 'Archive/Remove completed tasks',
        function: this.removeCompletedTasks
      }
    ]

    const chosen = await this.tp.system.suggester(options.map(x => x.label), options)
    if (chosen) {
      const result = await chosen.function(this, chosen.params)
      // Detect if invoked via Templater's "Create" command instead of the "Insert" command.
      // Both commands exist for every template in enabled_templates_hotkeys. If the wrong
      // one is bound to the hotkey, Templater creates a new Untitled note and uses the
      // template output as its content.
      // We detect this by comparing the Templater target file path (the new Untitled file)
      // against the currently active view's file path (still the original, because Templater
      // hasn't opened the new file yet when the template runs).
      // Returning null signals Templater to delete the erroneously created new file.
      if (this.view?.file?.path != null && this.file.path !== this.view.file.path) {
        return null
      }
      return result
    } else {
      return ''
    }
  }

  /**
   * Inserts a new task.
   * If the file is in edit mode, it inserts the task at the current position.
   * If the file is in read mode, it changes to edit mode and adds the task at the end of the file.
   */
  insertNewTask(note, params) {
    if (!note.isEditMode()) {
      // File is currently in Read mode
      note.setEditMode(true)
      note.view.editor.setCursor({ line: 9999, ch: 9999 }) // Move the cursor to the end of the file
    }
    const cursor = note.view.editor.getCursor()
    const currentLine = note.getCurrentLine()
    let prefix = '- [ ] '
    if (currentLine === prefix) {
      prefix = '' // We're already on a new task line
    } else if (cursor.ch > 0) {
      prefix = '\n' + prefix
    }

    const taskCreated = '➕' + moment().format('YYYY-MM-DD')
    let task = ` ${taskCreated}`

    if (params) {
      if (params.type === 'waiting-on') {
        task = `#waiting-on  ${taskCreated}`
      }
    }

    // Insert the task directly via the editor API rather than relying on Templater's
    // return-value mechanism. This is important for "Create" mode compatibility:
    // when Templater's "Create" command is used, note.view.editor still refers to
    // the ORIGINAL file's editor (Templater hasn't switched the active leaf yet),
    // so replaceRange puts the task in the right place in both Insert and Create mode.
    note.view.editor.replaceRange(prefix + task, cursor)

    setTimeout(() => {
      // After inserting the task, move the cursor before the date-added value.
      // Yes a timeout is a "bad" way to do this, but it's simple and it works.
      const cursor = note.view.editor.getCursor()
      cursor.ch -= (taskCreated.length + 1)
      note.view.editor.setCursor(cursor)
    }, 150)

    return ''
  }

  toggleSomeday(note) {
    toggleIndicator(note, '#someday')
    return ''
  }

  togglePriority(note) {
    toggleIndicator(note, '🔼')
    return ''
  }

  async removeCompletedTasks(note) {
    if (note.file.path === completedTasksNote) {
      // Don't perform archive function if we're inside the completed tasks note
      return
    }

    // Find all completed tasks in the current note
    const currentNoteContents = await note.getContents()
    const taskRegex = /(?<=(^|\n))[ \t]*- \[x\].*?(\n|$)/sg
    const completedTasks = currentNoteContents.match(taskRegex)

    if (!completedTasks) {
      // Don't perform archive function if there is nothing to archive
      return
    }

    // Append tasks to the achive completed tasks note
    let completedNoteContent = await note.getContents(completedTasksNote)
    completedNoteContent += completedTasks
      .map(task => {
        task = task.trimEnd()
        // Check to see if there is a completed date in the task, and add one if it's not there
        if (!task.match(/✅\s?\d{4}-\d{2}-\d{2}/)) {
          task += ' ✅' + moment().format('YYYY-MM-DD')
        }
        return task + '\n'
      })
      .join('')
    note.setContents(completedNoteContent, completedTasksNote).then()

    // Remove tasks from the current note
    await note.setContents(currentNoteContents.replace(taskRegex, ''))
  }

  async moveSomedayTasks(note) {
    if (note.file.path === somedayTasksNote) {
      // Don't perform archive function if we're inside the #someday tasks note
      return
    }

    // Find all #someday tasks in the current note
    const currentNoteContents = await note.getContents()
    const taskRegex = /(?<=(^|\n))[ \t]*- \[.\][^\n]*?#someday[^\n]*?(\n|$)/sg
    const somedayTasks = currentNoteContents.match(taskRegex)

    if (!somedayTasks) {
      // Don't perform archive function if there is nothing to archive
      return
    }

    // Append tasks to the #someday tasks note
    let somedayNoteContent = await note.getContents(somedayTasksNote)
    somedayNoteContent += somedayTasks
      .map(task => {
        task = task.trimEnd()
        return task + '\n'
      })
      .join('')
    note.setContents(somedayNoteContent, somedayTasksNote).then()

    // Remove tasks from the current note
    await note.setContents(currentNoteContents.replace(taskRegex, ''))
  }
}
module.exports = main
