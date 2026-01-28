const express = require('express');
const mysql = require('mysql2');
const path = require('path');

const app = express();
const PORT = 3000;


app.use(express.urlencoded({ extended: true }));
app.use(express.json());

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));


const db = mysql.createPool({
  host: 'localhost',
  user: 'root',
  password: '',
  database: 'magasin_db',
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

db.getConnection((err, connection) => {
  if (err) console.error('Erreur BD:', err);
  else {
    console.log('BD connectée');
    connection.release();
  }
});

app.get('/', (req, res) => {
  db.query('SELECT * FROM produits', (err, produits) => {
    if (err) {
      console.error('Erreur récupération produits:', err);
      return res.status(500).send('Erreur base de données');
    }
    res.render('index', { produits });
  });
});

app.get('/ajouter', (req, res) => {
  res.render('ajouter', { erreur: null, valeurs: {} });
});

app.post('/produits', (req, res) => {
  const { nom, prix, quantite, categorie } = req.body;

  if (!nom || !prix || quantite === '' || !categorie) {
    return res.render('ajouter', { erreur: 'Tous les champs sont obligatoires', valeurs: req.body });
  }

  if (prix <= 0) {
    return res.render('ajouter', { erreur: 'Le prix doit être supérieur à 0', valeurs: req.body });
  }

  if (quantite < 0) {
    return res.render('ajouter', { erreur: 'La quantité ne peut pas être négative', valeurs: req.body });
  }

  db.query(
    'INSERT INTO produits (nom, prix, quantite, categorie) VALUES (?, ?, ?, ?)',
    [nom, prix, quantite, categorie],
    (err, result) => {
      if (err) {
        console.error('Erreur insertion produit:', err);
        return res.render('ajouter', { erreur: 'Erreur lors de l\'ajout', valeurs: req.body });
      }
      res.redirect('/');
    }
  );
});

app.get('/modifier/:id', (req, res) => {
  db.query('SELECT * FROM produits WHERE id = ?', [req.params.id], (err, result) => {
    if (err) {
      console.error('Erreur récupération produit:', err);
      return res.status(500).send('Erreur base de données');
    }
    if (result.length === 0) return res.status(404).send('Produit non trouvé');
    res.render('modifier', { produit: result[0], erreur: null });
  });
});

app.post('/produits/:id/modifier', (req, res) => {
  const { nom, prix, quantite, categorie } = req.body;

  if (!nom || !prix || quantite === '' || !categorie) {
    return res.render('modifier', { produit: { id: req.params.id, ...req.body }, erreur: 'Erreur champs' });
  }

  db.query(
    'UPDATE produits SET nom=?, prix=?, quantite=?, categorie=? WHERE id=?',
    [nom, prix, quantite, categorie, req.params.id],
    (err) => {
      if (err) {
        console.error('Erreur modification produit:', err);
        return res.render('modifier', { produit: { id: req.params.id, ...req.body }, erreur: 'Erreur lors de la modification' });
      }
      res.redirect('/');
    }
  );
});

app.get('/vendre/:id', (req, res) => {
  db.query('SELECT * FROM produits WHERE id = ?', [req.params.id], (err, result) => {
    if (err) {
      console.error('Erreur récupération produit pour vente:', err);
      return res.status(500).send('Erreur base de données');
    }
    if (result.length === 0) return res.status(404).send('Produit non trouvé');
    if (result[0].quantite <= 0) return res.status(400).send('Produit en rupture de stock');
    res.render('vendre', { produit: result[0], erreur: null });
  });
});

app.post('/produits/:id/vendre', (req, res) => {
  const { quantite_vendue } = req.body;
  const id = req.params.id;

  if (!quantite_vendue) {
    return db.query('SELECT * FROM produits WHERE id = ?', [id], (err, result) => {
      if (err) return res.status(500).send('Erreur');
      res.render('vendre', { produit: result[0], erreur: 'Quantité requise' });
    });
  }

  const quantite = parseInt(quantite_vendue);
  if (isNaN(quantite) || quantite <= 0) {
    return db.query('SELECT * FROM produits WHERE id = ?', [id], (err, result) => {
      if (err) return res.status(500).send('Erreur');
      res.render('vendre', { produit: result[0], erreur: 'Quantité invalide' });
    });
  }

  db.query('SELECT quantite FROM produits WHERE id = ?', [id], (err, result) => {
    if (err) {
      console.error('Erreur vérification stock:', err);
      return res.status(500).send('Erreur base de données');
    }
    if (result.length === 0) return res.status(404).send('Produit non trouvé');
    const quantite_dispo = result[0].quantite;
    if (quantite > quantite_dispo) {
      return res.render('vendre', { produit: { id, quantite: quantite_dispo }, erreur: 'Quantité insuffisante en stock' });
    }

    const nouvelle_quantite = quantite_dispo - quantite;
    db.query('UPDATE produits SET quantite = ? WHERE id = ?', [nouvelle_quantite, id], (err) => {
      if (err) {
        console.error('Erreur vente produit:', err);
        return res.status(500).send('Erreur lors de la vente');
      }
      res.redirect('/');
    });
  });
});

app.post('/produits/:id/supprimer', (req, res) => {
  db.query('SELECT quantite FROM produits WHERE id=?', [req.params.id], (err, r) => {
    if (err) {
      console.error('Erreur récupération quantite:', err);
      return res.status(500).send('Erreur base de données');
    }
    if (r.length === 0) return res.status(404).send('Produit non trouvé');
    if (r[0].quantite > 0) return res.send('Suppression interdite : produit en stock');

    db.query('DELETE FROM produits WHERE id=?', [req.params.id], (err) => {
      if (err) {
        console.error('Erreur suppression produit:', err);
        return res.status(500).send('Erreur lors de la suppression');
      }
      res.redirect('/');
    });
  });
});


app.get('/recherche', (req, res) => {
  let sql = 'SELECT * FROM produits WHERE 1=1';
  const params = [];

  if (req.query.categorie) {
    sql += ' AND categorie=?';
    params.push(req.query.categorie);
  }
  if (req.query.prix_min) {
    sql += ' AND prix>=?';
    params.push(req.query.prix_min);
  }
  if (req.query.prix_max) {
    sql += ' AND prix<=?';
    params.push(req.query.prix_max);
  }
  if (req.query.en_stock) {
    sql += ' AND quantite>0';
  }

  db.query(sql, params, (err, produits) => {
    if (err) {
      console.error('Erreur recherche produits:', err);
      return res.status(500).send('Erreur base de données');
    }
    res.render('recherche', { produits, filtres: req.query });
  });
});


app.get('/stats', (req, res) => {
  db.query(
    `SELECT
      COUNT(*) AS total_produits,
      SUM(quantite) AS total_articles_en_stock,
      SUM(prix*quantite) AS valeur_stock_fcfa,
      ROUND(AVG(prix)) AS prix_moyen_fcfa,
      COUNT(CASE WHEN quantite = 0 THEN 1 END) AS produits_rupture_stock
    FROM produits`,
    (err, r) => {
      if (err) {
        console.error('Erreur stats:', err);
        return res.status(500).send('Erreur serveur');
      }
      res.render('statistiques', { stats: r[0] });
    }
  );
});


app.listen(PORT, () => {
  console.log(`Serveur connecté et démarré sur le port ${PORT}`);
});
