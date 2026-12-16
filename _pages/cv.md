---
layout: archive
title: "CV"
permalink: /cv/
author_profile: true
redirect_from:
  - /resume
---

{% include base_path %}

[English version (PDF)](/files/En_CV.pdf)

[Chinese version (PDF)](/files/Zh_CV.pdf)

Education
======
* **PhD**, **Nanyang Technological University**, Singapore (Aug 2026–present)\
  College of Computing and Data Science (CCDS)\
  Supervisor: [Prof. Yingzhen Li](http://yingzhenli.net/home/en/)\
  Scholarship: **NTU Research Scholarship (RSS)**

* **MSc**, Applied Computational Science and Engineering, **Imperial College London** (2024-2025)  
  Department of Earth Sciences and Engineering | **Distinction**  
  Key Courses: Computational Mathematics (A\*), Machine Learning (A\*), Fluid Dynamics (A\*), Deep Learning (A\*)

* **BSc**, Applied Mathematics, **Taiyuan University of Technology** (2020-2024)  
  Department of Mathematics | **GPA: 4.5/5.0 (2/40)**  
  Key Courses: Mathematical Analysis (97), Advanced Algebra (98), Numerical Analysis (94)  
  Awards: Academic Outstanding Individual (2020-2024)

Publications
======

<ul>
{% for paper in site.data.homepage.papers %}
<li><h3 class="archive__item-title"><a href="{{ paper.detail | default: paper.url | escape }}">{{ paper.title | escape }}</a></h3>
<p class="archive__item-excerpt">{{ paper.venue | escape }}, {{ paper.year | escape }}{% if paper.presentation != empty %} · {{ paper.presentation | escape }}{% endif %}</p></li>
{% endfor %}
</ul>
