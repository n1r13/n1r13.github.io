# Engineering portfolio

A free website for your CAD projects. You add a STEP file and some text, and the site turns the model into something visitors can rotate, zoom and move in their browser.

## Put it online the first time

1. On GitHub, create a **public** repository. Name it `yourname.github.io` (with your GitHub username) to get the address `https://yourname.github.io`. Any other name also works and is added to the end of the address.
2. Open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Put the contents of this folder in the repository's `main` branch, including the `.github` folder.
4. Open the **Actions** tab and watch "Publish website" finish. The address appears there.

If the first run failed because Pages was not switched on yet, open it and choose **Re-run all jobs**.

## Add a project

Each folder inside `projects` is one page. To add one:

1. Make a folder with a short name in small letters and dashes, such as `projects/robot-arm`. The name becomes the web address.
2. Put your model in it. STEP is best. IGES, STL and GLB also work. If you add several models, visitors get a button for each.
3. Add a file called `project.md`:

```
---
title: Robot arm
summary: One sentence that appears under the title and on the home page.
order: 1
up: z
facts:
  Role: Mechanical design
  Tools: SolidWorks
  Year: 2026
---

Write your explanation here. Leave a blank line between paragraphs.

## A heading

![A photo of the finished arm](photo.jpg)
```

4. Upload the folder to GitHub (**Add file > Upload files**, then drag it in). The site updates itself in a few minutes.

| Setting | What it does |
|---|---|
| `title`, `summary` | The name and the one-line description |
| `order` | Lowest number comes first. The first project is the one turning on the home page |
| `up` | Which way is up in your CAD file: `z` or `y`. If the model lies on its side, use the other one. SolidWorks usually needs `y` |
| `facts` | Any short facts you like, shown beside the text |
| `hidden: true` | Keeps a project off the site |

Colours come from the CAD file. Parts without a colour appear light grey.

To remove a sample project, delete its folder. Your name, introduction and links are in `site.yml`. Files in a folder called `public`, such as `resume.pdf`, are copied to the site, so a link in `site.yml` can use `url: resume.pdf`.

## Limits

- GitHub accepts files up to 25 MB when you upload through the website, and up to 100 MB with GitHub Desktop or git.
- The published site can be up to 1 GB, with about 100 GB of visits a month.
- The repository is public, so people can find the original CAD files there. The site itself has no download button.

## If an update fails

The old version stays online. Open the **Actions** tab and the failed run. The message names the file and what to change.

## Preview on your own computer (optional)

Install [Node.js](https://nodejs.org) 22 or newer, then run `npm install` once, `npm run build`, and `npm run preview`. Open http://127.0.0.1:8000.
