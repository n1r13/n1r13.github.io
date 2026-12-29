# n1r13.github.io
Noah Ralph's Engineering Portfolio

## How this site works

A free website for your CAD projects. You add a STEP file and some text, and the site turns the model into something visitors can rotate, zoom, take apart and click through part by part.

## Put it online the first time

1. On GitHub, create a **public** repository. Name it `yourname.github.io` (with your GitHub username) to get the address `https://yourname.github.io`. Any other name also works and is added to the end of the address.
2. Open **Settings > Pages** and set **Source** to **GitHub Actions**.
3. Put the contents of this folder in the repository's `main` branch, including the `.github` folder.
4. Open the **Actions** tab and watch "Publish website" finish. The address appears there.

If the first run failed because Pages was not switched on yet, open it and choose **Re-run all jobs**.

## Add a project

Each folder inside `projects` is a section of the home page, and its name is the heading. Each folder inside a section is one project page. To add one:

1. Inside a section, make a folder with a short name in small letters and dashes, such as `projects/Personal Projects/robot-arm`. The name becomes the web address (`robot-arm.html`), so it can't be used twice, even in different sections.
2. Put your model in it. STEP is best. IGES, STL and GLB also work. If you add several models, visitors get a slider to move between them. See [Several models on one page](#several-models-on-one-page).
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
| `order` | Lowest number comes first. The first project is the one turning on the home page, and its section comes first |
| `up` | Which way is up in your CAD file: `z` or `y`. If the model lies on its side, use the other one. SolidWorks usually needs `y` |
| `explode` | Assemblies get an Explode slider by themselves. Set `x`, `y` or `z` to move parts along that axis of your CAD file only, or `off` to remove the slider |
| `parts` | What visitors read when they click a part. See below |
| `models` | The order, names and details of the models, if there are several. See below |
| `facts` | Any short facts you like, shown beside the text |
| `hidden: true` | Keeps a project off the site |

To add a section, make a new folder in `projects`. You can use capitals and spaces in its name. It appears on the home page once it has a project in it. Moving a project to another section doesn't change its address.

### Describe the parts

If your STEP file keeps its parts separate, the page lists them by the names they have in your CAD program, and visitors can click any of them. The size is filled in for you. To say more, add `parts` to the settings at the top of `project.md`:

```
parts:
  Base plate: One sentence is enough.
  Output shaft:
    note: What it does and why you designed it this way.
    Material: 4140 steel
    Process: Turned, then ground
```

Use the names shown in the parts list. Copies of the same part share one line, so describe them once. If a name doesn't match, the build stops and lists the names it found.

The write-up can point at a part too. `[output shaft](#part-output-shaft)` becomes a link that selects it in the model. Use small letters, with dashes for spaces.

To choose which way a part moves with the Explode slider, add `explode` under its name:

```
parts:
  Output shaft:
    note: What it does and why you designed it this way.
    explode: up
```

It can be `up`, `down`, `left`, `right`, `front` or `back`, as seen from the front of the model on the page, or `stay` to keep the part in place. The part goes exactly that way, even through parts that stay or go elsewhere. Parts sent the same way keep their order, so they don't pass through each other. Parts without it are worked out automatically. It has no effect if the project's own `explode` is `off`.

### Several models on one page

Put all the model files in the same project folder. To choose their order and say something about each, add `models` to the settings, using the file names without the ending:

```
models:
  camera: One sentence is enough.
  butterfly:
    title: Spring butterfly
    note: What visitors read under the model.
    up: y
    Difficulty: Hard
```

Everything is optional. The note appears below the slider and changes with the model. Anything you write after the second `---` appears under it for every model. Without `title` the name comes from the file name, and without `up` the project's own setting is used. Any other line, such as `Difficulty`, is shown as a fact. A model can also have its own `parts`, written the same way as above, which helps when two models have parts with the same name. The first model is the one pictured on the home page.

Colours come from the CAD file. Parts without a colour appear light grey.

To remove a project, delete its folder. Your name, introduction and links are in `site.yml`. Files in a folder called `public`, such as `resume.pdf`, are copied to the site, so a link in `site.yml` can use `url: resume.pdf`.

## Limits

- GitHub accepts files up to 25 MB when you upload through the website, and up to 100 MB with GitHub Desktop or git.
- The published site can be up to 1 GB, with about 100 GB of visits a month.
- The repository is public, so people can find the original CAD files there. The site itself has no download button.

## If an update fails

The old version stays online. Open the **Actions** tab and the failed run. The message names the file and what to change.

## Work on it on your own computer (optional)

Install [Node.js](https://nodejs.org) 24, then run `npm install` once.

- `npm run dev` shows the site at http://localhost:4321 and updates as you edit anything in `src`. Restart it after changing `projects` or `site.yml`.
- `npm run build`, then `npm run preview`, shows the finished site at http://127.0.0.1:8000.

`npm install` may mention vulnerabilities in `svgo` and the packages it uses. They belong to the build tool and are not part of the published site. Don't run `npm audit fix --force`, which would install an older Astro.

## Where things are

| File | What it does |
|---|---|
| `src/components/ProjectExplorer.jsx` | Holds what is selected, exploded or hidden, and passes it to everything below |
| `src/components/ModelSlider.jsx` | The slider between models, when a project has several |
| `src/components/PartsList.jsx` | The parts list and the details that open in it |
| `src/components/Scene.jsx` | The 3D model: colours, highlighting and clicks |
| `src/rig.js` | Camera movement |
| `src/pages`, `src/layouts` | The pages themselves, written in Astro |
| `src/style.css` | Colours, type, layout and page transitions |
| `scripts` | Turns STEP files into web models before each build |
