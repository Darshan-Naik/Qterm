package main

import "testing"

func TestAQuestionIsAnsweredInTheWindow(t *testing.T) {
	a := &App{}
	a.questions.say = func(q AppQuestion) bool {
		go func() {
			a.AppQuestionSeen(q.ID)
			a.AnswerAppQuestion(q.ID, AppAnswer{OK: true, Remember: true})
		}()
		return true
	}
	got, asked := a.askInWindow(AppQuestion{Title: "Sure?"})
	if !asked || !got.OK || !got.Remember {
		t.Fatalf("answer = %+v, asked = %v", got, asked)
	}
	if len(a.questions.open) != 0 {
		t.Fatal("an answered question is still open")
	}
}

func TestAQuestionNobodyCanBeAsked(t *testing.T) {
	a := &App{}
	if _, asked := a.askInWindow(AppQuestion{}); asked {
		t.Fatal("asked without a window")
	}
	// A page that says nothing is given up on.
	a.questions.say = func(AppQuestion) bool { return true }
	if _, asked := a.askInWindow(AppQuestion{}); asked {
		t.Fatal("asked a page that never answered")
	}
	// A page that reloads with the question up can't answer it any more.
	a.questions.say = func(q AppQuestion) bool {
		go func() {
			a.AppQuestionSeen(q.ID)
			a.AppQuestionsReady()
		}()
		return true
	}
	if _, asked := a.askInWindow(AppQuestion{}); asked {
		t.Fatal("asked a page that is gone")
	}
}
