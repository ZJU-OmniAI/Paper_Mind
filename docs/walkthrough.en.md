# From saving a paper to finding it again

[← Project overview](../README.md) · [中文教程](walkthrough.zh-CN.md)

Follow the same sample paper, **Reading Papers with Evidence-Aware Agents**, through every step. Save it today; find it later using the **Agents** tag, even if you have forgotten the title.

**Open a paper → Check the details → Choose tags → Save → Open the library → Search tags → Filter papers → Read the details**

New here? [Load the extension](../README.md#quick-start) first. Saving and tag filtering need no API key. Tag descriptions in these screenshots are prewritten demo text; configure an LLM to generate descriptions for your own collection.

## 01 · Open a paper and click Paper_Mind in the toolbar

The extension attempts to bring the page's **title, abstract, authors, year, venue, source link and selected text** into the capture popup. Check the extracted content and edit or complete any missing fields. The **🖍 Highlights & notes** switch at the top turns on highlighting for this page (see [Highlights and notes on any web page](../README.md#1-highlights-and-notes-on-any-web-page)); you can leave it off while saving.

<p align="center"><img src="../assets/screenshots/step-01-capture-en.png" width="400" alt="Step 1: the capture popup contains the sample paper's extracted title, abstract, source link and selected text"></p>

## 02 · Search for an existing tag and read its description

Type **agent** in the tag input near the bottom. The existing **Agents** tag appears with a description. Read its scope, then click the suggestion to select it.

Search works across names, aliases and descriptions. **Reuse the existing tag** to keep related papers together instead of creating a new spelling for each one.

<p align="center"><img src="../assets/screenshots/step-02-tag-search-en.png" width="400" alt="Step 2: searching agent finds the existing Agents tag with a description of its scope"></p>

## 03 · Remember it in one sentence and set its reading status

Also select **Evaluation**, set a **4.5** score, and write: “Check tool evidence before an agent answers questions about a paper.” Choose **Reading** as the status. Longer discussion points can stay in the notes. Then click **Save to library**.

The memory sentence captures your own impression in up to 280 characters. Reading status has its own field, so “Read” and “To read” need not become topic tags. Saving without topic tags is also possible: the paper goes to Unsorted.

<p align="center"><img src="../assets/screenshots/step-03-ready-to-save-en.png" width="400" alt="A memory sentence, Reading status, two topic tags and a 4.5 score before saving"></p>

## 04 · Confirm that the paper was saved

The popup shows **Already saved** with the stored tags, and the sample library grows from **8 to 9 papers**. A **Saved to the local library ✓** message confirms the submission.

**View in manager** opens this paper directly. For the walkthrough, click **Open** in the top-right corner instead, so we can find it from the complete library.

<p align="center"><img src="../assets/screenshots/step-04-saved-en.png" width="400" alt="Step 4: after a real form submission, the saved banner shows both tags, the library count is 9 and the local-save confirmation appears"></p>

## 05 · Open the library and see the new paper first

In **Paper Library**, sort by **Recently added**. The new paper appears first, with its title, abstract, score and both tags visible on the card.

![Step 5: the library contains nine papers, with Reading Papers with Evidence-Aware Agents first](../assets/screenshots/step-05-library-en.png)

## 06 · Forgot the title? Start with a remembered concept

In **What do you remember?**, type “agents that read papers”. Local matching immediately searches existing tag names, aliases and descriptions. Each candidate shows its description and paper count.

For a looser memory, such as “answering with evidence and fewer hallucinations”, click **Match existing tags with AI**. The model also considers linked paper titles and memory sentences, returning up to six existing tags with reasons. **Searching never creates tags.** If the model is unavailable, local matches remain available.

This screenshot shows local matching before choosing a tag; all nine papers remain in the library.

![A remembered concept matches the existing Agents tag, with its description](../assets/screenshots/step-06-find-tag-en.png)

## 07 · Choose Agents: nine papers become three

Click **Agents → View papers** to see the **three** linked papers, including the one just saved. The selected tag appears in the filter row. The remembered sentence does not remain as a literal full-text constraint.

Choose additional tags and match all or any, then narrow by reading status or score. A separate full-text search remains available for remembered titles and exact keywords. **Clear filters** returns to the full library.

![The Agents tag leads to three saved papers, including the original memory sentence](../assets/screenshots/step-07-tag-results-en.png)

## 08 · Open the paper and recover your reading notes

Click **Reading Papers with Evidence-Aware Agents**. Its detail page shows the saved abstract, **Agents / Evaluation** tags and your note about evidence verification. The original page link is preserved with the notes too.

You have gone from a research topic back to the paper—and the reason you wanted to read it again.

![Step 8: opening the same paper from the tag results reveals its abstract, both tags, source link and previously saved reading note](../assets/screenshots/step-08-paper-detail-en.png)

## What's next

- **Keep reading with highlights.** Turn on **Highlights & notes** on the paper's page, highlight in five colors and add notes; every highlight is gathered on the Notes page. See [Highlights and notes on any web page](../README.md#1-highlights-and-notes-on-any-web-page).
- **Understand a research direction.** Open a tag's topic analysis to compare its papers on a design-space chart and in a design matrix. See [Topic analysis](../README.md#topic-analysis-compare-the-papers-under-one-tag).
- **Fuse ideas across tags.** Choose 2–4 tags in Deep exploration. See [Deep exploration](../README.md#deep-exploration-fuse-principles-across-tags-for-new-ideas).
