package lsp

import "sync"

// documents tracks which files a server has open. The editor opens files for
// as long as they are shown; a check or a lookup from elsewhere borrows one
// for a moment. A server must see one open and one close per file whoever
// asks, so both go through here, and in order: the lock is held while the
// notification is written.
type documents struct {
	mu   sync.Mutex
	send func(method string, params interface{}) error
	open map[string]*document // by decoded path
}

type document struct {
	uri     string
	editor  bool
	borrows int
}

func newDocuments(send func(string, interface{}) error) *documents {
	return &documents{send: send, open: map[string]*document{}}
}

func didOpenParams(uri, languageID, text string) map[string]interface{} {
	return map[string]interface{}{
		"textDocument": map[string]interface{}{
			"uri": uri, "languageId": languageID, "version": 1, "text": text,
		},
	}
}

func didCloseParams(uri string) map[string]interface{} {
	return map[string]interface{}{"textDocument": map[string]interface{}{"uri": uri}}
}

// notify forwards one of the editor's notifications.
func (d *documents) notify(method string, params interface{}) error {
	uri := documentURI(params)
	if uri == "" {
		return d.send(method, params)
	}
	d.mu.Lock()
	defer d.mu.Unlock()
	path := uriToPath(uri)
	doc := d.open[path]
	switch method {
	case "textDocument/didOpen":
		if doc != nil {
			// Borrowed, or opened by an editor that never closed it: the text
			// being opened now is the one that counts.
			_ = d.send("textDocument/didClose", didCloseParams(doc.uri))
		} else {
			doc = &document{}
			d.open[path] = doc
		}
		doc.uri, doc.editor = uri, true
	case "textDocument/didClose":
		if doc == nil {
			return nil
		}
		doc.editor = false
		if doc.borrows > 0 {
			return nil
		}
		delete(d.open, path)
	}
	return d.send(method, params)
}

// editorHas reports whether the editor has the file open.
func (d *documents) editorHas(path string) bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	doc := d.open[path]
	return doc != nil && doc.editor
}

// borrow makes sure the server has the file, opening it with text when
// nothing has. It returns the URI the server knows it by.
func (d *documents) borrow(uri, languageID, text string) string {
	d.mu.Lock()
	defer d.mu.Unlock()
	path := uriToPath(uri)
	doc := d.open[path]
	if doc == nil {
		doc = &document{uri: uri}
		d.open[path] = doc
		_ = d.send("textDocument/didOpen", didOpenParams(uri, languageID, text))
	}
	doc.borrows++
	return doc.uri
}

// borrowAnew is borrow for a caller waiting on the server's report: a file
// already on loan is closed and opened again, since a server reports on a file
// when it is opened, not when it is asked for twice.
func (d *documents) borrowAnew(uri, languageID, text string) string {
	d.mu.Lock()
	if doc := d.open[uriToPath(uri)]; doc != nil && !doc.editor {
		uri = doc.uri
		_ = d.send("textDocument/didClose", didCloseParams(uri))
		_ = d.send("textDocument/didOpen", didOpenParams(uri, languageID, text))
	}
	d.mu.Unlock()
	return d.borrow(uri, languageID, text)
}

// release gives a borrowed file back. True when that closed it.
func (d *documents) release(uri string) bool {
	d.mu.Lock()
	defer d.mu.Unlock()
	path := uriToPath(uri)
	doc := d.open[path]
	if doc == nil {
		return false
	}
	doc.borrows--
	if doc.borrows > 0 || doc.editor {
		return false
	}
	delete(d.open, path)
	_ = d.send("textDocument/didClose", didCloseParams(doc.uri))
	return true
}
